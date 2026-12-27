/**
 * PATH's trains now, and at any time since 2026-12-27 17:11 UTC, from the Port Authority's arrival predictions
 * (`specs/live-trains.md`). Both are open to any site (CORS `*`).
 *
 * - `/api/live`: `ridepath.json` now, and with `?history=<minutes>` (≤ 30) the snapshots `path-live` archived in those
 *   minutes, for a client that links and places trains itself (`/live`).
 * - `/api/live/trains`: every train, linked and placed (`src/live/trains.ts`), now or with `?t=<epoch seconds>` then.
 */
import { type Snapshot, HISTORY, LINES, STATIONS, arrive, known, locate, trains } from '../src/live/trains'

const RIDEPATH = 'https://www.panynj.gov/bin/portauthority/ridepath.json'
const PREFIX = 'live/ridepath/v1/'
const DATA = 'https://data.pa.hccs.dev'
const USER_AGENT = 'pa.hccs.dev live map (https://github.com/hudcostreets/path)'
const { floor, max, min, round } = Math

export interface LiveEnv {
    /** Bucket `path`, where `path-live` writes */
    LIVE?: R2Bucket
}

const minuteKey = (ms: number) => {
    const iso = new Date(ms).toISOString()
    return `${PREFIX}${iso.slice(0, 10)}/${iso.slice(11, 16).replace(':', '-')}.json.gz`
}

/** Archived minutes this isolate has read; once written, a minute never changes */
const MINUTES = new Map<string, Snapshot[]>()
const KEEP_MINUTES = 64

async function readMinute(env: LiveEnv, key: string, ms: number, now: number): Promise<Snapshot[] | null> {
    const obj = await env.LIVE?.get(key)
    if (obj) {
        const body = obj.httpMetadata?.contentEncoding === 'gzip' ? obj.body.pipeThrough(new DecompressionStream('gzip')) : obj.body
        return (await new Response(body).json<{ snapshots: Snapshot[] }>()).snapshots
    }
    // `wrangler dev`'s bucket is a local, empty one, so read the public copy; but only once the minute is surely
    // written (a tick ends ~1:42 after its minute starts), since asking for one before then caches a 404 at the edge.
    if (now - ms < 150_000) return null
    const res = await fetch(`${DATA}/${key}`, { cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 86_400, '400-599': 60 } } })
    return res.ok ? (await res.json<{ snapshots: Snapshot[] }>()).snapshots : null
}

/** One archived minute's snapshots, or none if it isn't there (yet) */
async function minute(env: LiveEnv, ms: number, now: number): Promise<Snapshot[]> {
    const key = minuteKey(ms)
    const had = MINUTES.get(key)
    if (had) return had
    const snapshots = await readMinute(env, key, ms, now)
    if (!snapshots) return []
    MINUTES.set(key, snapshots)
    if (MINUTES.size > KEEP_MINUTES) MINUTES.delete(MINUTES.keys().next().value!)
    return snapshots
}

/** The archived snapshots of the minutes starting in [`fromMs`, `toMs`), less those repeated from one minute to the next */
async function archived(env: LiveEnv, fromMs: number, toMs: number, now: number): Promise<Snapshot[]> {
    const starts: number[] = []
    for (let ms = floor(fromMs / 60_000) * 60_000; ms < toMs; ms += 60_000) starts.push(ms)
    const out: Snapshot[] = []
    let last = ''
    // Each minute starts with the previous one's last snapshot
    for (const s of (await Promise.all(starts.map(ms => minute(env, ms, now)))).flat()) {
        const json = JSON.stringify(s)
        if (json !== last) out.push(s)
        last = json
    }
    return out
}

async function current(): Promise<{ snapshot?: Snapshot, error?: string }> {
    try {
        // Shared by everyone at this Cloudflare location for 5 s; the source changes every ~16 s
        const res = await fetch(RIDEPATH, {
            headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
            cf: { cacheEverything: true, cacheTtl: 5 },
            signal: AbortSignal.timeout(8_000),
        })
        if (!res.ok) return { error: `ridepath.json: HTTP ${res.status}` }
        return { snapshot: await res.json<Snapshot>() }
    } catch (e) {
        return { error: `ridepath.json: ${e}` }
    }
}

/** The newest `lastUpdated` in a snapshot, epoch seconds */
const newest = (s: Snapshot) => {
    let m = -Infinity
    for (const r of s.results) for (const d of r.destinations) for (const msg of d.messages) m = max(m, Date.parse(msg.lastUpdated) / 1000)
    return m
}

const json = (body: unknown, status: number, cacheControl: string) => Response.json(body, {
    status,
    headers: { 'cache-control': cacheControl, 'access-control-allow-origin': '*' },
})

/** Never cached: on `hccs.dev`, a cached response's short `max-age` comes back as the zone's 4 h (njt `7b8deea`) */
const NO_STORE = 'no-store'

export async function live(url: URL, env: LiveEnv): Promise<Response> {
    const now = Date.now()
    const minutes = max(0, min(30, Number(url.searchParams.get('history')) || 0))
    const [{ snapshot, error }, history] = await Promise.all([
        current(),
        archived(env, now - minutes * 60_000, floor(now / 60_000) * 60_000, now),
    ])
    return json({ now: now / 1000, snapshot, error, history }, snapshot ? 200 : 502, NO_STORE)
}

const NAMES = new Map(LINES.map(l => [l.id, l.name]))
const r5 = (x: number) => round(x * 1e5) / 1e5

/** Trains at `t` (epoch seconds) from `snapshots`, in a shape for other sites: no internal fields, station names, rounded coordinates */
export function placed(snapshots: Snapshot[], t: number) {
    return trains(known(snapshots)(t), t).map(tr => {
        const { station, from, to, frac, lon, lat } = locate(tr, t)
        return {
            line: tr.line, name: NAMES.get(tr.line), colors: tr.colors, target: tr.target, headsign: tr.headsign, dir: tr.dir,
            ...station
                ? { station, stationName: STATIONS[station].name }
                : { from, to, fromName: STATIONS[from!].name, toName: STATIONS[to!].name, frac: round(frac * 1000) / 1000 },
            lon: r5(lon), lat: r5(lat),
            stops: tr.stops.map(({ station, at }) => ({ station, at: round(at) })),
            arrive: round(arrive(tr)),
        }
    })
}

/** Seconds old a `t` can be before its answer is final: by then its minutes are written */
const SETTLED = 300
/** `?t=` at least this old (s) is shared between viewers for 15 s: everyone asking for the same moment (njt's map asks
 *  for a minute ago, in 15 s steps) gets one answer. Its minutes are archived by then, bar possibly one being written. */
const SHARED = 60

/** The edge cache (`caches.default`), or a stand-in */
export type EdgeCache = Pick<Cache, 'match' | 'put'>

export async function liveTrains(url: URL, env: LiveEnv, cache?: EdgeCache): Promise<Response> {
    const now = Date.now()
    const tParam = url.searchParams.get('t')
    if (tParam !== null) {
        const t = Number(tParam)
        if (!Number.isFinite(t) || t > now / 1000) return json({ error: `t=${tParam}: not a past epoch second` }, 400, NO_STORE)
        const age = now / 1000 - t
        const cacheControl = age > SETTLED ? 'public, max-age=86400' : age >= SHARED ? 'public, max-age=15' : NO_STORE
        const shared = cacheControl === NO_STORE ? undefined : cache
        const hit = await shared?.match(url.href)
        if (hit) {
            // On hccs.dev, a hit's max-age comes back as the zone's Browser Cache TTL (4 h): restore ours
            const res = new Response(hit.body, hit)
            res.headers.set('cache-control', cacheControl)
            return res
        }
        const snapshots = (await archived(env, (t - HISTORY - 60) * 1000, t * 1000, now)).filter(s => newest(s) <= t)
        const res = json({ t, trains: placed(snapshots, t) }, 200, cacheControl)
        await shared?.put(url.href, res.clone())
        return res
    }
    const [{ snapshot, error }, history] = await Promise.all([
        current(),
        archived(env, now - (HISTORY + 60) * 1000, floor(now / 60_000) * 60_000, now),
    ])
    if (!snapshot) return json({ error }, 502, NO_STORE)
    const t = now / 1000
    return json({ t, trains: placed([...history, snapshot], t) }, 200, NO_STORE)
}
