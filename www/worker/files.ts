/**
 * `/files` (`specs/done/files-browser.md`): path's DVX-tracked files as an `@rdub/file-tree` `Store`.
 *
 * The bucket is a DVX cache, its objects named by md5, so it can't be listed by name. Names, sizes and versions come
 * from `files.json` instead (written from the git-tracked `.dvc`s and their history by `scripts/files-manifest.mjs`),
 * and each read maps a path to its bytes: in the DVX cache by md5, or for a file committed to git, in the repo at a
 * commit.
 *
 * Keys, beyond each file's path:
 * - `@<commit>/<path>`: the tree as of a commit (any unique prefix of at least 7 hex digits): each file's version then.
 * - `<path>.dvc`: the file's `.dvc`, as text. Not listed; the browser links to it.
 */
import { type Entry, type GetResult, NotFoundError, type Range, type Store } from '@rdub/file-tree'
import type { DvxCommit, DvxInfo } from '../src/dvx'

export type { DvxCommit, DvxInfo }

export interface DvxVersion {
    /** Index into `DvxManifest.commits` of the commit that introduced these bytes; absent for an uncommitted change. */
    c?: number
    md5: string
    size: number
    /** Its md5 isn't in the DVX cache on R2 (never pushed), so it can't be read. */
    missing?: true
}

export interface DvxFile {
    /** Repo-relative, e.g. `data/2024.pqt`. */
    path: string
    md5: string
    size: number
    /** Committed to git itself (`meta.git_tracked`), so not in the DVX cache. */
    git?: boolean
    /** The `.dvc`'s text. */
    dvc: string
    /** Newest first; the first is the current one. */
    versions: DvxVersion[]
}

export interface DvxManifest {
    /** GitHub `owner/name`. */
    repo: string
    /** Newest first. */
    commits: DvxCommit[]
    files: DvxFile[]
}

/** One version's bytes, as `DvxStoreOptions.url` locates them. */
export interface DvxObject {
    path: string
    md5: string
    git: boolean
    /** The commit holding these bytes, for a `git` file. */
    sha?: string
}

export interface DvxStoreOptions {
    /** The URL of a version's bytes. */
    url: (o: DvxObject) => string
    /** For the breadcrumb's root. */
    describe?: string
    fetch?: (url: string, init?: RequestInit) => Promise<Response>
}

const CONTENT_TYPES: Record<string, string> = {
    dvc: 'application/yaml',
    gif: 'image/gif',
    jpg: 'image/jpeg',
    json: 'application/json',
    mp4: 'video/mp4',
    pdf: 'application/pdf',
    png: 'image/png',
    pqt: 'application/vnd.apache.parquet',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}

/** By extension: the objects carry none, and the PDF and media viewers display what the browser can render inline. */
export function contentType(path: string): string | undefined {
    return CONTENT_TYPES[path.slice(path.lastIndexOf('.') + 1).toLowerCase()]
}

const AT = /^@([0-9a-f]{7,40})(?:\/|$)/

/** A `@<commit>/` key's commit index and the rest of the key, or `null` for a plain key. Throws `NotFoundError` for a
 *  commit that isn't one of the manifest's (or is ambiguous). */
export function splitAt(m: DvxManifest, key: string): { at: string, c: number, rest: string } | null {
    const match = AT.exec(key)
    if (!match) return null
    const hits = m.commits.flatMap((c, i) => c.sha.startsWith(match[1]) ? [i] : [])
    if (hits.length !== 1) throw new NotFoundError(key)
    return { at: `@${match[1]}/`, c: hits[0], rest: key.slice(match[0].length) }
}

/** A file's version as of commit index `c` (the newest at or before it), or `undefined` if it didn't exist yet. */
export function versionAt(f: DvxFile, c: number): DvxVersion | undefined {
    return f.versions.find(v => v.c !== undefined && v.c >= c)
}

/** `/api/dvx?path=`: a file's `.dvc` and versions, for the browser's `.dvc` page. */
export function dvxInfo(m: DvxManifest, path: string): DvxInfo | null {
    const f = m.files.find(f => f.path === path)
    if (!f) return null
    const head = f.versions[0]
    return {
        path: f.path,
        size: f.size,
        git: !!f.git,
        repo: m.repo,
        dvc: f.dvc,
        versions: f.versions.flatMap(v => v.c === undefined ? [] : [{ ...m.commits[v.c], md5: v.md5, size: v.size, ...(v.missing ? { missing: true as const } : {}) }]),
        ...(head.c === undefined ? { uncommitted: { md5: head.md5, size: head.size } } : {}),
    }
}

/** `Cache-Control` for a key's listing or bytes: `@<commit>/…` is a commit's tree, which never changes; the rest is the deployed manifest's, which changes with the next deploy. */
export function cacheControl(key: string): string {
    return AT.test(key) ? 'public, max-age=31536000, immutable' : 'public, max-age=300'
}

export function DvxStore(m: DvxManifest, opts: DvxStoreOptions): Store {
    const byPath = new Map(m.files.map(f => [f.path, f]))
    const get = opts.fetch ?? ((url, init) => fetch(url, init))
    const text = new TextEncoder()

    /** The files in a key's tree (current, or as of its `@<commit>`), that tree's key prefix, and the rest of the key. */
    function tree(key: string): { at: string, rest: string, files: { f: DvxFile, v: DvxVersion }[] } {
        const at = splitAt(m, key)
        if (!at) return { at: '', rest: key, files: m.files.map(f => ({ f, v: f.versions[0] })) }
        const files = m.files.flatMap(f => { const v = versionAt(f, at.c); return v ? [{ f, v }] : [] })
        return { at: at.at, rest: at.rest, files }
    }

    return {
        describe: () => opts.describe,

        async list(prefix) {
            const { at, rest, files } = tree(prefix)
            const p = rest === '' || rest.endsWith('/') ? rest : `${rest}/`
            const dirs = new Set<string>()
            const entries: Entry[] = []
            for (const { f, v } of files) {
                if (!f.path.startsWith(p)) continue
                const tail = f.path.slice(p.length)
                const slash = tail.indexOf('/')
                if (slash < 0) entries.push({ key: at + f.path, size: v.size, isDir: false })
                else dirs.add(at + p + tail.slice(0, slash + 1))
            }
            if ((at || p) && !entries.length && !dirs.size) throw new NotFoundError(prefix)
            const byKey = (a: Entry, b: Entry) => a.key.localeCompare(b.key)
            return { entries: [...[...dirs].map(key => ({ key, isDir: true })).sort(byKey), ...entries.sort(byKey)] }
        },

        async get(path: string, range?: Range): Promise<GetResult> {
            const type = contentType(path)
            const out = (bytes: Uint8Array, totalSize: number): GetResult =>
                ({ bytes, totalSize, ...(type ? { contentType: type } : {}) })
            const span = (size: number) => ({
                start: range ? range.offset : 0,
                end: range ? Math.min(range.offset + range.length, size) : size,
            })

            const dvcOf = path.endsWith('.dvc') ? byPath.get(path.slice(0, -4)) : undefined
            if (dvcOf) {
                const bytes = text.encode(dvcOf.dvc)
                const { start, end } = span(bytes.length)
                return out(start >= end ? new Uint8Array(0) : bytes.slice(start, end), bytes.length)
            }

            const { rest, files } = tree(path)
            const hit = files.find(({ f }) => f.path === rest)
            if (!hit) throw new NotFoundError(path)
            const { f, v } = hit
            const { start, end } = span(v.size)
            if (range && start >= end) return out(new Uint8Array(0), v.size)
            if (f.git && v.c === undefined) throw new Error(`${path}: its change isn't committed yet, so it isn't on GitHub`)
            const sha = f.git ? m.commits[v.c!].sha : undefined
            const res = await get(
                opts.url({ path: f.path, md5: v.md5, git: !!f.git, ...(sha ? { sha } : {}) }),
                range ? { headers: { Range: `bytes=${start}-${end - 1}` } } : undefined,
            )
            // A listed file whose bytes aren't there: a 500, not a 404, since the file does exist.
            if (res.status === 404) {
                throw new Error(sha
                    ? `${path}: not on GitHub at ${sha.slice(0, 7)}`
                    : `${path}: its md5 (${v.md5}) isn't in the DVX cache`)
            }
            if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
            const bytes = new Uint8Array(await res.arrayBuffer())
            // A server that ignores `Range` sends the whole object.
            return out(range && res.status === 200 ? bytes.slice(start, end) : bytes, v.size)
        },

        capabilities: { range: true },
    }
}
