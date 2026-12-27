/**
 * `/api/live`: PATH's arrival predictions now, for the live map (`specs/live-trains.md`).
 *
 * `?history=<minutes>` (≤ 30) adds the snapshots `path-live` archived in those minutes, so a map can place trains that have
 * already left the stations that list them (`known` in `src/live/trains.ts`).
 */
const RIDEPATH = 'https://www.panynj.gov/bin/portauthority/ridepath.json'
const PREFIX = 'live/ridepath/v1/'
const DATA = 'https://data.pa.hccs.dev'
const USER_AGENT = 'pa.hccs.dev live map (https://github.com/hudcostreets/path)'

export interface LiveEnv {
    /** Bucket `path`, where `path-live` writes */
    LIVE?: R2Bucket
}

interface Snapshot { results: unknown[] }

const minuteKey = (ms: number) => {
    const iso = new Date(ms).toISOString()
    return `${PREFIX}${iso.slice(0, 10)}/${iso.slice(11, 16).replace(':', '-')}.json.gz`
}

/** One archived minute's snapshots, or none if it isn't there */
async function minute(env: LiveEnv, ms: number, now: number): Promise<Snapshot[]> {
    const key = minuteKey(ms)
    const obj = await env.LIVE?.get(key)
    if (obj) {
        const body = obj.httpMetadata?.contentEncoding === 'gzip' ? obj.body.pipeThrough(new DecompressionStream('gzip')) : obj.body
        return (await new Response(body).json<{ snapshots: Snapshot[] }>()).snapshots
    }
    // `wrangler dev`'s bucket is a local, empty one, so read the public copy; but only once the minute is surely
    // written (a tick ends ~1:42 after its minute starts), since asking for one before then caches a 404 at the edge.
    if (now - ms < 150_000) return []
    const res = await fetch(`${DATA}/${key}`, { cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 86_400, '400-599': 60 } } })
    return res.ok ? (await res.json<{ snapshots: Snapshot[] }>()).snapshots : []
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

export async function live(url: URL, env: LiveEnv): Promise<Response> {
    const now = Date.now()
    const minutes = Math.max(0, Math.min(30, Number(url.searchParams.get('history')) || 0))
    const starts = Array.from({ length: minutes }, (_, i) => Math.floor(now / 60_000 - minutes + i) * 60_000)
    const [{ snapshot, error }, ...past] = await Promise.all([current(), ...starts.map(ms => minute(env, ms, now))])
    // Each archived minute starts with the previous one's last snapshot
    const history: Snapshot[] = []
    let last = ''
    for (const s of past.flat()) {
        const json = JSON.stringify(s)
        if (json !== last) history.push(s)
        last = json
    }
    return Response.json(
        { now: now / 1000, snapshot, error, history },
        // Never cached: on `hccs.dev`, a cached response's short `max-age` comes back as the zone's 4 h
        { status: snapshot ? 200 : 502, headers: { 'cache-control': 'no-store' } },
    )
}
