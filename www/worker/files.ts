/**
 * `/files` (`specs/files-browser.md`): path's DVX-tracked files as an `@rdub/file-tree` `Store`.
 *
 * The bucket is a DVX cache, its objects named by md5, so it can't be listed by name. Names and sizes come from
 * `files.json` instead (written from the git-tracked `.dvc`s by `scripts/files-manifest.mjs`), and each read maps the
 * path to its md5's object.
 */
import { type Entry, type GetResult, NotFoundError, type Range, type Store } from '@rdub/file-tree'

export interface DvxFile {
    /** Repo-relative, e.g. `data/2024.pqt`. */
    path: string
    md5: string
    size: number
}

export interface DvxStoreOptions {
    /** The URL of the object holding an md5's bytes. */
    url: (md5: string) => string
    /** For the breadcrumb's root. */
    describe?: string
    fetch?: (url: string, init?: RequestInit) => Promise<Response>
}

const CONTENT_TYPES: Record<string, string> = {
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

export function DvxStore(files: readonly DvxFile[], opts: DvxStoreOptions): Store {
    const byPath = new Map(files.map(f => [f.path, f]))
    const get = opts.fetch ?? ((url, init) => fetch(url, init))
    return {
        describe: () => opts.describe,

        async list(prefix) {
            const p = prefix === '' || prefix.endsWith('/') ? prefix : `${prefix}/`
            const dirs = new Set<string>()
            const entries: Entry[] = []
            for (const f of files) {
                if (!f.path.startsWith(p)) continue
                const rest = f.path.slice(p.length)
                const slash = rest.indexOf('/')
                if (slash < 0) entries.push({ key: f.path, size: f.size, isDir: false })
                else dirs.add(p + rest.slice(0, slash + 1))
            }
            if (p && !entries.length && !dirs.size) throw new NotFoundError(prefix)
            const byKey = (a: Entry, b: Entry) => a.key.localeCompare(b.key)
            return { entries: [...[...dirs].map(key => ({ key, isDir: true })).sort(byKey), ...entries.sort(byKey)] }
        },

        async get(path: string, range?: Range): Promise<GetResult> {
            const f = byPath.get(path)
            if (!f) throw new NotFoundError(path)
            const out = (bytes: Uint8Array): GetResult => {
                const type = contentType(path)
                return { bytes, totalSize: f.size, ...(type ? { contentType: type } : {}) }
            }
            const end = range ? Math.min(range.offset + range.length, f.size) : f.size
            if (range && range.offset >= end) return out(new Uint8Array(0))
            const res = await get(opts.url(f.md5), range ? { headers: { Range: `bytes=${range.offset}-${end - 1}` } } : undefined)
            // A listed file whose bytes were never uploaded: a 500, not a 404, since the file does exist.
            if (res.status === 404) throw new Error(`${path}: its md5 (${f.md5}) isn't in the DVX cache`)
            if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
            const bytes = new Uint8Array(await res.arrayBuffer())
            // A server that ignores `Range` sends the whole object.
            return out(range && res.status === 200 ? bytes.slice(range.offset, end) : bytes)
        },

        capabilities: { range: true },
    }
}
