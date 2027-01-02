import { EMPTY_ALERTS } from 'tk-cfw'
import { expect, test } from 'vitest'
import { ALERTS_KEY, liveHealth, runLiveAlerts } from './live-health'

const key = (minute: string) => `live/ridepath/v1/2027-01-02/${minute}.json.gz`
const at = (time: string) => Date.parse(`2027-01-02T${time}Z`)

/** An archive with `minutes` (`HH-MM` → when it was written, `HH:MM:SS`), recording what's read and written. */
function bucket(minutes: Record<string, string>) {
    const heads: string[] = []
    const puts: [string, unknown][] = []
    const stored: Record<string, string> = {}
    return {
        heads, puts, stored, minutes,
        head: async (k: string) => {
            heads.push(k)
            const entry = Object.entries(minutes).find(([minute]) => key(minute) === k)
            return entry ? { uploaded: new Date(at(entry[1])) } : null
        },
        get: async (k: string) => k in stored ? { text: async () => stored[k] } : null,
        put: async (k: string, value: string) => {
            stored[k] = value
            puts.push([k, JSON.parse(value)])
        },
    }
}

/** A `Sync` that records each call and answers with the thread's ID */
function slack() {
    const calls: [string[], string | undefined][] = []
    return { calls, sync: async (messages: string[], thread?: string) => { calls.push([messages, thread]); return thread ?? 'T1' } }
}

const STALE_10 = ":warning: `path-live` hasn't archived a minute for 10 min; the last is `2027-01-02/14-28`. Its logs are in the Cloudflare dashboard."
const RESOLVED = ":white_check_mark: *Resolved*: `path-live` is archiving PATH's arrival predictions again"

test('a healthy archive: three heads, back to the newest minute; no posts, no writes', async () => {
    const b = bucket({ '14-37': '14:39:42', '14-38': '14:40:12' })
    const s = slack()
    expect(await runLiveAlerts(b, s.sync, at('14:40:30'))).toEqual(EMPTY_ALERTS)
    expect(b.heads).toEqual([key('14-40'), key('14-39'), key('14-38')])
    expect(s.calls).toEqual([])
    expect(b.puts).toEqual([])
})

test('9 min without a minute is quiet; 10 min posts, naming the last one, and keeps the thread', async () => {
    const b = bucket({ '14-28': '14:31:12' })
    const s = slack()
    expect(await liveHealth(b, at('14:40:30'))).toEqual({ computed_at: at('14:40:30') / 1000, latest: { minute: '2027-01-02/14-28', uploaded: at('14:31:12') / 1000 } })
    await runLiveAlerts(b, s.sync, at('14:40:30'))
    expect(s.calls).toEqual([])
    expect(b.puts).toEqual([])

    b.minutes['14-28'] = '14:30:12'
    const firing = { pending: {}, firing: { 'live-archive': { since: '2027-01-02T14:40:30.000Z', thread: 'T1', text: STALE_10 } } }
    expect(await runLiveAlerts(b, s.sync, at('14:40:30'))).toEqual(firing)
    expect(s.calls).toEqual([[[STALE_10], undefined]])
    expect(b.puts).toEqual([[ALERTS_KEY, firing]])
})

test('while it fires, nothing more is posted or written; when minutes land, a reply resolves it', async () => {
    const b = bucket({ '14-28': '14:30:12' })
    const s = slack()
    await runLiveAlerts(b, s.sync, at('14:40:30'))
    await runLiveAlerts(b, s.sync, at('14:41:30'))
    await runLiveAlerts(b, s.sync, at('14:42:30'))
    expect(s.calls).toEqual([[[STALE_10], undefined]])

    b.minutes['14-41'] = '14:43:12'
    expect(await runLiveAlerts(b, s.sync, at('14:43:30'))).toEqual(EMPTY_ALERTS)
    expect(s.calls).toEqual([[[STALE_10], undefined], [[STALE_10, RESOLVED], 'T1']])
    expect(b.puts).toEqual([
        [ALERTS_KEY, { pending: {}, firing: { 'live-archive': { since: '2027-01-02T14:40:30.000Z', thread: 'T1', text: STALE_10 } } }],
        [ALERTS_KEY, EMPTY_ALERTS],
    ])
})

test('none in the last 15 min: 16 heads, and a post that says so', async () => {
    const b = bucket({})
    const s = slack()
    await runLiveAlerts(b, s.sync, at('14:40:30'))
    expect(b.heads).toEqual(['14-40', '14-39', '14-38', '14-37', '14-36', '14-35', '14-34', '14-33', '14-32', '14-31', '14-30', '14-29', '14-28', '14-27', '14-26', '14-25'].map(key))
    expect(s.calls).toEqual([[[":warning: `path-live` hasn't archived a minute in over 15 min. Its logs are in the Cloudflare dashboard."], undefined]])
})
