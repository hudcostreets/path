import { afterEach, describe, expect, it, vi } from 'vitest'
import MINUTE from '../src/live/fixtures/2026-12-27T17-12.json'
import { liveTrains } from './live'

/** A bucket holding only the fixture minute */
const env = {
    LIVE: {
        get: async (key: string) => key === 'live/ridepath/v1/2026-12-27/17-12.json.gz'
            ? { body: new Response(JSON.stringify(MINUTE)).body, httpMetadata: {} }
            : null,
    },
} as never

interface Placed {
    line: string, target: string, frac?: number
    station?: string, stationName?: string, from?: string, fromName?: string, to?: string, toName?: string
}
const where = (tr: Placed) => `${tr.line} →${tr.target}: ${tr.station ? `at ${tr.station}` : `${tr.from}→${tr.to} ${Math.round(tr.frac! * 100)}%`}`

describe('/api/live/trains', () => {
    afterEach(() => {
        vi.unstubAllGlobals()
        vi.useRealTimers()
    })

    it('?t= places trains then, from the archive', async () => {
        // Minutes not in the bucket are looked for on the public host (`wrangler dev`'s bucket is empty); none are there
        const fetched: string[] = []
        vi.stubGlobal('fetch', async (url: string) => {
            fetched.push(url)
            return new Response('', { status: 404 })
        })
        const t = MINUTE.polls[MINUTE.polls.length - 1].at
        const res = await liveTrains(new URL(`https://pa.hccs.dev/api/live/trains?t=${t}`), env)
        expect([res.status, res.headers.get('cache-control'), res.headers.get('access-control-allow-origin')])
            .toEqual([200, 'public, max-age=86400', '*'])
        const body = await res.json<{ t: number, trains: Placed[] }>()
        expect(body.t).toBe(t)
        expect([body.trains[0], body.trains[1]].map(({ station, stationName, from, fromName, to, toName }) => ({ station, stationName, from, fromName, to, toName })))
            .toEqual([
                { station: 'NWK', stationName: 'Newark', from: undefined, fromName: undefined, to: undefined, toName: undefined },
                { station: undefined, stationName: undefined, from: 'HAR', fromName: 'Harrison', to: 'JSQ', toName: 'Journal Square' },
            ])
        // The trains `trains.test.ts` finds in this minute's last lists. Two are placed from arrivals seen during the
        // minute, not back from their next stop by the schedule: at Harrison at 12:12:10 (16% of the way to Journal
        // Square, due 12:21:37), and at Exchange Place at 12:11:48 (72% of the way to Grove Street, due 12:14:26).
        expect(body.trains.map(where)).toEqual([
            'NWK-WTC →WTC: at NWK',
            'NWK-WTC →WTC: HAR→JSQ 16%',
            'NWK-WTC →NWK: at WTC',
            'NWK-WTC →NWK: EXP→GRV 72%',
            'JSQ-33S →33S: at JSQ',
            'JSQ-33S →33S: JSQ→GRV 88%',
            'JSQ-33S →33S: NEW→CHR 76%',
            'JSQ-33S →JSQ: at 33S',
            'JSQ-33S →JSQ: 23S→14S 68%',
            'JSQ-33S →JSQ: CHR→NEW 73%',
            'HOB-WTC →HOB: at WTC',
            'HOB-WTC →HOB: EXP→NEW 27%',
            'HOB-33S →33S: at HOB',
            'HOB-33S →33S: at HOB',
            'HOB-33S →33S: HOB→CHR 96%',
            'HOB-33S →HOB: at 33S',
        ])
        // The 16 minutes before `t`'s, and its own
        expect(fetched.map(u => u.replace(/.*\/2026-12-27\//, ''))).toEqual([
            '16-57', '16-58', '16-59', '17-00', '17-01', '17-02', '17-03', '17-04', '17-05', '17-06', '17-07', '17-08',
            '17-09', '17-10', '17-11', '17-13',
        ].map(m => `${m}.json.gz`))
    })

    it('shares `?t=` a minute or more old through the edge cache, for 15 s; not newer', async () => {
        vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
        const t = MINUTE.polls[MINUTE.polls.length - 1].at
        vi.useFakeTimers({ toFake: ['Date'], now: (t + 90) * 1000 })
        const stored = new Map<string, Response>()
        const cache = {
            match: async (key: string) => stored.get(key),
            // As on hccs.dev: what comes back has the zone's Browser Cache TTL for its max-age
            put: async (key: string, res: Response) => {
                const kept = new Response(res.body, res)
                kept.headers.set('cache-control', 'max-age=14400')
                stored.set(key, kept)
            },
        } as never
        const url = new URL(`https://pa.hccs.dev/api/live/trains?t=${t}`)
        const first = await liveTrains(url, env, cache)
        const second = await liveTrains(url, env, cache)
        const recent = new URL(`https://pa.hccs.dev/api/live/trains?t=${t + 45}`)
        const third = await liveTrains(recent, env, cache)
        expect([first, second, third].map(r => r.headers.get('cache-control'))).toEqual(['public, max-age=15', 'public, max-age=15', 'no-store'])
        expect([...stored.keys()]).toEqual([url.href])
        const [a, b] = await Promise.all([first.json<{ trains: unknown[] }>(), second.json<{ trains: unknown[] }>()])
        expect([b, a.trains.length]).toEqual([a, 16])
    })

    it('rejects a `t` that isn\'t past', async () => {
        const res = await liveTrains(new URL('https://pa.hccs.dev/api/live/trains?t=99999999999'), env)
        expect([res.status, await res.json()]).toEqual([400, { error: 't=99999999999: not a past epoch second' }])
    })
})
