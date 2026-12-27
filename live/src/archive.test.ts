import { describe, expect, test } from 'vitest'
import { type Clock, gzip, minuteKey, parseMinuteKey, tick } from './archive'

const T0 = Date.parse('2026-12-27T16:05:00Z')
const LM = 'Sun, 27 Dec 2026 16:04:56 GMT'

const body = (station: string) => JSON.stringify({ results: [{ consideredStation: station, destinations: [] }] })
const A = body('NWK')
const B = body('HAR')

type Reply = { text: string, status?: number, ms?: number } | { reject: string, ms?: number }

/** A clock that only moves when the code under test sleeps or fetches, and a `fetch` that plays `replies` in order */
function fake(replies: Reply[]) {
    let now = T0
    const clock: Clock = { now: () => now, sleep: async ms => { now += ms } }
    const fetch = async () => {
        const reply = replies.shift()!
        now += reply.ms ?? 100
        if ('reject' in reply) throw new Error(reply.reject)
        return new Response(reply.text, {
            status: reply.status ?? 200,
            headers: { 'last-modified': LM, age: '4', 'cf-ray': 'a7098513f99c6b6f-EWR' },
        })
    }
    return { clock, fetch }
}

const ok = (at: number, text: string, snapshot: number, ms = 100) => ({
    at: (T0 + at) / 1000, ms, status: 200, last_modified: Date.parse(LM) / 1000, age: 4, colo: 'EWR', bytes: text.length, snapshot,
})

describe('tick', () => {
    test('keeps each distinct body once, in order, and points every poll at its body', async () => {
        const { clock, fetch } = fake([A, A, B, B, B, A].map(text => ({ text })))
        expect(await tick(T0, { fetch, clock })).toEqual({
            scheduled_at: T0 / 1000,
            started_at: T0 / 1000,
            ended_at: (T0 + 50_100) / 1000,
            polls: [ok(0, A, 0), ok(10_000, A, 0), ok(20_000, B, 1), ok(30_000, B, 1), ok(40_000, B, 1), ok(50_000, A, 2)],
            snapshots: [JSON.parse(A), JSON.parse(B), JSON.parse(A)],
        })
    })

    test('records failures as errors, and a body seen before them is not stored again', async () => {
        const { clock, fetch } = fake([
            { text: A },
            { text: 'Service Unavailable', status: 503 },
            { text: '<html>' },
            { reject: 'TimeoutError: The operation was aborted due to timeout', ms: 8000 },
            { text: '{"error": "x"}' },
            { text: A },
        ])
        const minute = await tick(T0, { fetch, clock })
        expect(minute.polls.map(({ status, snapshot, error }) => ({ status, snapshot, error }))).toEqual([
            { status: 200, snapshot: 0, error: undefined },
            { status: 503, snapshot: undefined, error: 'Error: HTTP 503: Service Unavailable' },
            { status: 200, snapshot: undefined, error: `SyntaxError: Unexpected token '<', "<html>" is not valid JSON` },
            { status: undefined, snapshot: undefined, error: 'Error: TimeoutError: The operation was aborted due to timeout' },
            { status: 200, snapshot: undefined, error: 'Error: No `results` array: {"error": "x"}' },
            { status: 200, snapshot: 0, error: undefined },
        ])
        expect(minute.polls[3].ms).toBe(8000)
        expect(minute.snapshots).toEqual([JSON.parse(A)])
    })

    test('after a slow poll, skips the slots it overran', async () => {
        const { clock, fetch } = fake([{ text: A, ms: 25_000 }, { text: A }, { text: A }, { text: A }, { text: A }])
        const minute = await tick(T0, { fetch, clock })
        expect(minute.polls.map(p => p.at - T0 / 1000)).toEqual([0, 25, 30, 40, 50])
    })
})

test('minute keys', () => {
    const key = minuteKey(T0 + 59_999)
    expect(key).toBe('live/ridepath/v1/2026-12-27/16-05.json.gz')
    expect(parseMinuteKey(key)).toBe(T0)
})

test('gzip', async () => {
    const text = JSON.stringify({ a: 'b'.repeat(1000) })
    const zipped = await gzip(text)
    const unzipped = await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
    expect([zipped.byteLength < 100, unzipped]).toEqual([true, text])
})
