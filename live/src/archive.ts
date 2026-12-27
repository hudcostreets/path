/** One minute of PATH's `ridepath.json`, as `path-live` archives it. See `specs/live-trains.md`. */

export const RIDEPATH_URL = 'https://www.panynj.gov/bin/portauthority/ridepath.json'
export const PREFIX = 'live/ridepath/v1/'

/** One poll of `ridepath.json`. Times are epoch seconds. */
export interface Poll {
    /** Our clock, when the request was sent */
    at: number
    /** Milliseconds until the body was read, or the poll failed */
    ms: number
    status?: number
    /** The response's `Last-Modified` */
    last_modified?: number
    /** The response's `Age`: seconds it sat in the Port Authority's cache */
    age?: number
    /** Cloudflare location that answered, from `cf-ray` */
    colo?: string
    bytes?: number
    /** Index into `Minute.snapshots` */
    snapshot?: number
    error?: string
}

/** `ridepath.json`'s body, as published */
export interface Snapshot {
    results: unknown[]
}

/** What one cron tick stored (`{PREFIX}{YYYY-MM-DD}/{HH-MM}.json.gz`) */
export interface Minute {
    scheduled_at: number
    started_at: number
    ended_at: number
    polls: Poll[]
    /** Distinct bodies, in the order first seen. The first poll's is always here, so each minute stands alone */
    snapshots: Snapshot[]
}

/** `live/ridepath/v1/YYYY-MM-DD/HH-MM.json.gz`, for the UTC minute of `ms` */
export function minuteKey(ms: number): string {
    const iso = new Date(ms).toISOString()
    return `${PREFIX}${iso.slice(0, 10)}/${iso.slice(11, 16).replace(':', '-')}.json.gz`
}

/** Inverse of `minuteKey`: the minute, epoch ms */
export function parseMinuteKey(key: string): number {
    const m = key.match(/(\d{4}-\d{2}-\d{2})\/(\d{2})-(\d{2})\.json\.gz$/)
    if (!m) throw new Error(`Not a minute key: ${key}`)
    return Date.parse(`${m[1]}T${m[2]}:${m[3]}:00Z`)
}

export interface Clock {
    /** Epoch ms */
    now(): number
    sleep(ms: number): Promise<void>
}

export const realClock: Clock = {
    now: () => Date.now(),
    sleep: ms => new Promise(r => setTimeout(r, ms)),
}

export interface TickOpts {
    fetch: (url: string, init: RequestInit) => Promise<Response>
    clock?: Clock
    /** Default 10 s: `Last-Modified` advances every ~16 s, so this sees every version */
    everyMs?: number
    /** Default 60 s */
    windowMs?: number
    timeoutMs?: number
    url?: string
}

const USER_AGENT = 'pa.hccs.dev PATH archive (https://github.com/hudcostreets/path)'

/** Poll `ridepath.json` for a minute, keeping each distinct body once */
export async function tick(scheduledMs: number, opts: TickOpts): Promise<Minute> {
    const { fetch, clock = realClock, everyMs = 10_000, windowMs = 60_000, timeoutMs = 8_000, url = RIDEPATH_URL } = opts
    const start = clock.now()
    const polls: Poll[] = []
    const snapshots: Snapshot[] = []
    let lastText: string | undefined
    for (let slot = start; slot < start + windowMs; slot += everyMs) {
        const wait = slot - clock.now()
        // After a slow poll, skip the slots it overran instead of bursting through them
        if (-wait >= everyMs) continue
        if (wait > 0) await clock.sleep(wait)
        const at = clock.now()
        const poll: Poll = { at: at / 1000, ms: 0 }
        try {
            const res = await fetch(url, {
                headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
                signal: AbortSignal.timeout(timeoutMs),
            })
            poll.status = res.status
            const lm = res.headers.get('last-modified')
            if (lm) poll.last_modified = Date.parse(lm) / 1000
            const age = res.headers.get('age')
            if (age !== null) poll.age = Number(age)
            const colo = res.headers.get('cf-ray')?.split('-')[1]
            if (colo) poll.colo = colo
            const text = await res.text()
            poll.bytes = text.length
            if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`)
            if (text !== lastText) {
                const body = JSON.parse(text) as Snapshot
                if (!Array.isArray(body?.results)) throw new Error(`No \`results\` array: ${text.slice(0, 200)}`)
                snapshots.push(body)
                lastText = text
            }
            poll.snapshot = snapshots.length - 1
        } catch (e) {
            poll.error = `${e}`.slice(0, 300)
        }
        poll.ms = clock.now() - at
        polls.push(poll)
    }
    return {
        scheduled_at: scheduledMs / 1000,
        started_at: start / 1000,
        ended_at: clock.now() / 1000,
        polls,
        snapshots,
    }
}

export async function gzip(text: string): Promise<ArrayBuffer> {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
    return new Response(stream).arrayBuffer()
}
