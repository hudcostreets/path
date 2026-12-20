import { describe, expect, it } from 'vitest'
import { type DvxManifest, DvxStore, cacheControl, dvxInfo } from './files'

const md5 = (n: number) => n.toString(16).padStart(32, '0')
const DVC = 'outs:\n- md5: …\n'
const SHA = ['c0'.padEnd(40, '0'), 'c1'.padEnd(40, '1'), 'c2'.padEnd(40, '2')]

/** Three commits, newest first. `2024.pqt` changed in each, and has an uncommitted change; the PDF (committed to git)
 *  changed in the oldest and newest; `traffic.pqt` and `hourly.pqt` appeared in the middle one. */
const M: DvxManifest = {
    repo: 'o/r',
    commits: [
        { sha: SHA[0], date: '2026-03-01T00:00:00Z', subject: 'March' },
        { sha: SHA[1], date: '2026-02-01T00:00:00Z', subject: 'February' },
        { sha: SHA[2], date: '2026-01-01T00:00:00Z', subject: 'January' },
    ],
    files: [
        { path: 'data/2024-PATH-Monthly-Ridership-Report.pdf', md5: md5(21), size: 4, git: true, dvc: DVC, versions: [
            { c: 0, md5: md5(21), size: 4 },
            { c: 2, md5: md5(22), size: 3 },
        ] },
        { path: 'data/2024.pqt', md5: md5(10), size: 10, dvc: DVC, versions: [
            { md5: md5(10), size: 10 },
            { c: 0, md5: md5(11), size: 9 },
            { c: 1, md5: md5(12), size: 8, missing: true },
            { c: 2, md5: md5(13), size: 7 },
        ] },
        { path: 'data/bt/traffic.pqt', md5: md5(30), size: 3, dvc: DVC, versions: [{ c: 1, md5: md5(30), size: 3 }] },
        { path: 'www/public/hourly.pqt', md5: md5(40), size: 2, dvc: DVC, versions: [{ c: 1, md5: md5(40), size: 2 }] },
    ],
}
const PDF = 'data/2024-PATH-Monthly-Ridership-Report.pdf'
const BYTES: Record<string, Uint8Array> = {
    [`https://r2.test/${md5(10)}`]: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
    [`https://r2.test/${md5(13)}`]: new Uint8Array([7, 7, 7, 7, 7, 7, 7]),
    [`https://gh.test/${SHA[0]}/${PDF}`]: new Uint8Array([37, 80, 68, 70]),
    [`https://gh.test/${SHA[2]}/${PDF}`]: new Uint8Array([37, 80, 68]),
}

type Call = { url: string, range: string | null }

/** Serves `BYTES` by URL (R2 by md5, GitHub by commit), honoring `Range` unless `ignoreRange`; records each request. */
function store({ ignoreRange = false } = {}) {
    const calls: Call[] = []
    const s = DvxStore(M, {
        url: o => o.git ? `https://gh.test/${o.sha}/${o.path}` : `https://r2.test/${o.md5}`,
        fetch: async (url, init) => {
            const range = new Headers(init?.headers).get('Range')
            calls.push({ url, range })
            const bytes = BYTES[url]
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
            { key: PDF, size: 4, isDir: false },
            { key: 'data/2024.pqt', size: 10, isDir: false },
        ] })
        expect(await s.list('www/public/')).toEqual({ entries: [
            { key: 'www/public/hourly.pqt', size: 2, isDir: false },
        ] })
        expect(calls).toEqual([])
    })

    it('lists the tree as of a commit: what existed then, at its sizes then, under the same `@<commit>/`', async () => {
        const { s } = store()
        expect(await s.list('@c222222')).toEqual({ entries: [
            { key: '@c222222/data/', isDir: true },
        ] })
        expect(await s.list('@c222222/data/')).toEqual({ entries: [
            { key: `@c222222/${PDF}`, size: 3, isDir: false },
            { key: '@c222222/data/2024.pqt', size: 7, isDir: false },
        ] })
        expect(await s.list('@c1111111111/data')).toEqual({ entries: [
            { key: '@c1111111111/data/bt/', isDir: true },
            { key: `@c1111111111/${PDF}`, size: 3, isDir: false },
            { key: '@c1111111111/data/2024.pqt', size: 8, isDir: false },
        ] })
    })

    it("is a 404 for a directory that isn't there, or a commit the manifest doesn't have", async () => {
        const { s } = store()
        await expect(s.list('data/nope/')).rejects.toMatchObject({ name: 'NotFoundError', message: 'not found: data/nope/' })
        await expect(s.list('@c222222/www/')).rejects.toMatchObject({ name: 'NotFoundError', message: 'not found: @c222222/www/' })
        await expect(s.list('@abcdef0/')).rejects.toMatchObject({ name: 'NotFoundError', message: 'not found: @abcdef0/' })
    })
})

describe('DvxStore.get', () => {
    it("reads a file's md5 object, typed by extension", async () => {
        const { s, calls } = store()
        expect(await s.get('data/2024.pqt')).toEqual({
            bytes: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
            totalSize: 10,
            contentType: 'application/vnd.apache.parquet',
        })
        expect(calls).toEqual([{ url: `https://r2.test/${md5(10)}`, range: null }])
    })

    it('reads a file committed to git from GitHub, at the commit that introduced its version', async () => {
        const { s, calls } = store()
        expect(await s.get(PDF)).toEqual({ bytes: new Uint8Array([37, 80, 68, 70]), totalSize: 4, contentType: 'application/pdf' })
        expect(await s.get(`@c1111111/${PDF}`)).toEqual({ bytes: new Uint8Array([37, 80, 68]), totalSize: 3, contentType: 'application/pdf' })
        expect(calls.map(c => c.url)).toEqual([`https://gh.test/${SHA[0]}/${PDF}`, `https://gh.test/${SHA[2]}/${PDF}`])
    })

    it('reads a version as of a commit', async () => {
        const { s, calls } = store()
        expect(await s.get('@c222222/data/2024.pqt')).toEqual({
            bytes: new Uint8Array([7, 7, 7, 7, 7, 7, 7]),
            totalSize: 7,
            contentType: 'application/vnd.apache.parquet',
        })
        await expect(s.get('@c222222/data/bt/traffic.pqt')).rejects.toMatchObject({ name: 'NotFoundError' })
        expect(calls).toEqual([{ url: `https://r2.test/${md5(13)}`, range: null }])
    })

    it("reads a file's `.dvc`, from the manifest", async () => {
        const { s, calls } = store()
        expect(await s.get('data/2024.pqt.dvc')).toEqual({
            bytes: new TextEncoder().encode(DVC),
            totalSize: new TextEncoder().encode(DVC).length,
            contentType: 'application/yaml',
        })
        expect(await s.get('data/2024.pqt.dvc', { offset: 2, length: 3 })).toMatchObject({ bytes: new TextEncoder().encode('ts:') })
        await expect(s.get('data/nope.pqt.dvc')).rejects.toMatchObject({ name: 'NotFoundError' })
        expect(calls).toEqual([])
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

    it("is a 404 for a path that isn't listed, and an error for a listed file whose bytes aren't there", async () => {
        const { s, calls } = store()
        await expect(s.get('data/nope.pqt')).rejects.toMatchObject({ name: 'NotFoundError' })
        await expect(s.get('data/bt/traffic.pqt')).rejects.toMatchObject({
            name: 'Error',
            message: `data/bt/traffic.pqt: its md5 (${md5(30)}) isn't in the DVX cache`,
        })
        expect(calls).toEqual([{ url: `https://r2.test/${md5(30)}`, range: null }])
    })
})

describe('dvxInfo', () => {
    it("is a file's `.dvc` and committed versions, newest first (flagging those not in the cache), and its uncommitted change", () => {
        expect(dvxInfo(M, 'data/2024.pqt')).toEqual({
            path: 'data/2024.pqt',
            size: 10,
            git: false,
            repo: 'o/r',
            dvc: DVC,
            versions: [
                { ...M.commits[0], md5: md5(11), size: 9 },
                { ...M.commits[1], md5: md5(12), size: 8, missing: true },
                { ...M.commits[2], md5: md5(13), size: 7 },
            ],
            uncommitted: { md5: md5(10), size: 10 },
        })
        expect(dvxInfo(M, 'data/bt/traffic.pqt')).toEqual({
            path: 'data/bt/traffic.pqt',
            size: 3,
            git: false,
            repo: 'o/r',
            dvc: DVC,
            versions: [{ ...M.commits[1], md5: md5(30), size: 3 }],
        })
        expect(dvxInfo(M, 'data/nope.pqt')).toBe(null)
    })
})

describe('cacheControl', () => {
    it("caches a commit's tree for good, and the deployed one until the next deploy, roughly", () => {
        expect([
            '@1234567/data/2024.pqt',
            `@${SHA[1]}/data/`,
            '@1234567',
            'data/2024.pqt',
            'data/',
            '',
            '@nothex/data/2024.pqt',
        ].map(cacheControl)).toEqual([
            'public, max-age=31536000, immutable',
            'public, max-age=31536000, immutable',
            'public, max-age=31536000, immutable',
            'public, max-age=300',
            'public, max-age=300',
            'public, max-age=300',
            'public, max-age=300',
        ])
    })
})
