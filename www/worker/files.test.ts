import { describe, expect, it } from 'vitest'
import { DvxStore } from './files'

const FILES = [
    { path: 'data/2024.pqt', md5: 'aa000000000000000000000000000001', size: 10 },
    { path: 'data/2024-PATH-Monthly-Ridership-Report.pdf', md5: 'bb000000000000000000000000000002', size: 4 },
    { path: 'data/bt/traffic.pqt', md5: 'cc000000000000000000000000000003', size: 3 },
    { path: 'www/public/hourly.pqt', md5: 'dd000000000000000000000000000004', size: 2 },
]
const BYTES: Record<string, Uint8Array> = {
    aa000000000000000000000000000001: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
    bb000000000000000000000000000002: new Uint8Array([37, 80, 68, 70]),
}

type Call = { url: string, range: string | null }

/** Serves `BYTES` by md5 URL, honoring `Range` unless `ignoreRange`; records each request. */
function store({ ignoreRange = false } = {}) {
    const calls: Call[] = []
    const s = DvxStore(FILES, {
        url: md5 => `https://r2.test/${md5}`,
        fetch: async (url, init) => {
            const range = new Headers(init?.headers).get('Range')
            calls.push({ url, range })
            const bytes = BYTES[url.slice('https://r2.test/'.length)]
            if (!bytes) return new Response('', { status: 404 })
            const m = /^bytes=(\d+)-(\d+)$/.exec(range ?? '')
            if (!m || ignoreRange) return new Response(bytes, { status: 200 })
            return new Response(bytes.slice(Number(m[1]), Number(m[2]) + 1), { status: 206 })
        },
    })
    return { s, calls }
}

describe('DvxStore.list', () => {
    it('lists one level, directories first, from the manifest', async () => {
        const { s, calls } = store()
        expect(await s.list('')).toEqual({ entries: [
            { key: 'data/', isDir: true },
            { key: 'www/', isDir: true },
        ] })
        expect(await s.list('data')).toEqual({ entries: [
            { key: 'data/bt/', isDir: true },
            { key: 'data/2024-PATH-Monthly-Ridership-Report.pdf', size: 4, isDir: false },
            { key: 'data/2024.pqt', size: 10, isDir: false },
        ] })
        expect(await s.list('www/public/')).toEqual({ entries: [
            { key: 'www/public/hourly.pqt', size: 2, isDir: false },
        ] })
        expect(calls).toEqual([])
    })

    it("is a 404 for a directory that isn't there", async () => {
        const { s } = store()
        await expect(s.list('data/nope/')).rejects.toMatchObject({ name: 'NotFoundError', message: 'not found: data/nope/' })
    })
})

describe('DvxStore.get', () => {
    it("reads a file's md5 object, typed by extension", async () => {
        const { s, calls } = store()
        expect(await s.get('data/2024-PATH-Monthly-Ridership-Report.pdf')).toEqual({
            bytes: new Uint8Array([37, 80, 68, 70]),
            totalSize: 4,
            contentType: 'application/pdf',
        })
        expect(calls).toEqual([{ url: 'https://r2.test/bb000000000000000000000000000002', range: null }])
    })

    it('reads a range, clamped to the file', async () => {
        const { s, calls } = store()
        expect(await s.get('data/2024.pqt', { offset: 2, length: 3 })).toEqual({
            bytes: new Uint8Array([2, 3, 4]),
            totalSize: 10,
            contentType: 'application/vnd.apache.parquet',
        })
        expect(await s.get('data/2024.pqt', { offset: 8, length: 100 })).toMatchObject({ bytes: new Uint8Array([8, 9]) })
        expect(await s.get('data/2024.pqt', { offset: 10, length: 4 })).toMatchObject({ bytes: new Uint8Array([]) })
        expect(calls.map(c => c.range)).toEqual(['bytes=2-4', 'bytes=8-9'])
    })

    it("slices the range itself when the server sends the whole object", async () => {
        const { s } = store({ ignoreRange: true })
        expect(await s.get('data/2024.pqt', { offset: 7, length: 2 })).toMatchObject({ bytes: new Uint8Array([7, 8]) })
    })

    it("is a 404 for a path that isn't listed, and an error for a listed file that was never uploaded", async () => {
        const { s, calls } = store()
        await expect(s.get('data/nope.pqt')).rejects.toMatchObject({ name: 'NotFoundError' })
        await expect(s.get('data/bt/traffic.pqt')).rejects.toMatchObject({
            name: 'Error',
            message: "data/bt/traffic.pqt: its md5 (cc000000000000000000000000000003) isn't in the DVX cache",
        })
        expect(calls).toEqual([{ url: 'https://r2.test/cc000000000000000000000000000003', range: null }])
    })
})
