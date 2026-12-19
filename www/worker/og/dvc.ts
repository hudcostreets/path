/** A DVX-tracked file's URL on R2, from its `.dvc` sidecar: the same content-addressed URL `vite-plugin-dvc` builds
 *  into the page (`vite.config.ts`'s `baseUrl`), so a card reads exactly the data its page plots. */
export const DVC_CACHE = 'https://data.pa.hccs.dev/.dvc/cache'

export function dvcUrl(dvc: string): string {
    const m = /^\s*-?\s*md5: ([0-9a-f]{32})$/m.exec(dvc)
    if (!m) throw new Error('.dvc: no md5')
    return md5Url(m[1])
}

/** A DVX cache object's URL on R2, by its md5. */
export function md5Url(md5: string): string {
    return `${DVC_CACHE}/files/md5/${md5.slice(0, 2)}/${md5.slice(2)}`
}
