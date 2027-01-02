/**
 * FE Worker (Workers + static Assets): serves the SPA from `env.ASSETS`, stamps OG meta into HTML responses per page
 * and section, and draws the cards those point at (`/og/<kind>.png`; `specs/done/section-dogi.md`). Also serves
 * `/api/files/*`: `@rdub/file-tree`'s list / get over the DVX-tracked files, behind the `/files` browser (`files.ts`);
 * `/api/dvx?path=`, a file's `.dvc` and versions, for its `.dvc` page there; and `/api/live` and `/api/live/trains`,
 * PATH's arrival predictions and trains, now or then (`live.ts`).
 *
 * `run_worker_first` (`wrangler.toml`) sends only page routes, `/og/*` and `/api/*` here; assets and data skip the Worker.
 */
import { createHandlers } from '@rdub/file-tree/server'
import { CATALOG } from '../src/catalog'
import { type DvxManifest, DvxStore, cacheControl, dvxInfo } from './files'
import FILES from './files.json'
import { type LiveEnv, live, liveTrains } from './live'
import { md5Url } from './og/dvc'
import { reviewPage } from './og/review'
import { type OgMeta, cardOgMeta, pageCard, routeOgMeta } from './og/routes'
import { type OgEnv, drawCard, serveCard } from './og/serve'

const MANIFEST = FILES as DvxManifest
const FILES_API = '/api/files'
const YEAR = 365 * 24 * 60 * 60
const files = createHandlers(DvxStore(MANIFEST, {
    // Imports committed to git (the PANYNJ PDFs) aren't in the DVX cache; GitHub serves them, with `Range`, by commit.
    url: o => o.git ? `https://raw.githubusercontent.com/${MANIFEST.repo}/${o.sha}/${o.path}` : md5Url(o.md5),
    // Each URL is an md5 or a commit's file, so its bytes never change. Only those bytes are cached, though: a 404 is an
    // md5 not pushed yet, or not at all, and a later push fixes it.
    fetch: (url, init) => fetch(url, { ...init, cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': YEAR, '300-599': -1 } } }),
}), { basePath: FILES_API, corsOrigin: null })

function withCaching(res: Response, url: URL): Response {
    if (res.status !== 200 && res.status !== 206) return res
    const out = new Response(res.body, res)
    out.headers.set('Cache-Control', cacheControl(url.searchParams.get('path') ?? url.searchParams.get('prefix') ?? ''))
    return out
}

function dvxResponse(url: URL): Response {
    const path = url.searchParams.get('path') ?? ''
    const info = dvxInfo(MANIFEST, path)
    return info ? Response.json(info) : Response.json({ error: `${path}: not DVX-tracked here` }, { status: 404 })
}

async function resolveOgMeta(url: URL): Promise<OgMeta> {
    const c = pageCard(url)
    if (!c) return routeOgMeta(url)
    // The image and title stand without the data; the description summarizes it.
    const meta = await drawCard(c).then(d => d.meta).catch(e => {
        console.error(`og meta ${url.pathname}${url.search}:`, e)
        return null
    })
    return cardOgMeta(url, c, meta)
}

export default {
    async fetch(request, env, ctx): Promise<Response> {
        const url = new URL(request.url)
        if (url.pathname.startsWith('/og/') && url.pathname.endsWith('.png')) {
            return serveCard(request, env, ctx)
        }
        if (url.pathname === '/og/review') {
            return reviewPage(url.origin)
        }
        if (url.pathname === '/catalog.json') {
            // For other sites' Data pages (`tk-catalog`), which fetch it from their own origins
            return Response.json(CATALOG, { headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' } })
        }
        if (url.pathname.startsWith('/api/')) {
            if (url.pathname === '/api/dvx') return withCaching(dvxResponse(url), url)
            if (url.pathname === '/api/live') return live(url, env)
            if (url.pathname === '/api/live/trains') return liveTrains(url, env, caches.default)
            const res = url.pathname.startsWith(`${FILES_API}/`) ? await files.handle(request) : null
            return res ? withCaching(res, url) : Response.json({ error: `${url.pathname}: not found` }, { status: 404 })
        }

        // `/files/*` pages get `/files`' shell, whatever their path: the asset server answers a path with `@`
        // (`/files/@<commit>/…`) with a 307 to its percent-encoded form.
        const shell = url.pathname.startsWith('/files/') ? new Request(new URL('/files', url), request) : request
        const response = await env.ASSETS.fetch(shell)
        if (!(response.headers.get('content-type') ?? '').includes('text/html')) {
            return response
        }
        const og = await resolveOgMeta(url)
        const attr = (content: string) => ({ element(el: Element) { el.setAttribute('content', content) } })
        return new HTMLRewriter()
            .on('meta[name="description"]', attr(og.description))
            .on('meta[property="og:title"]', attr(og.title))
            .on('meta[property="og:description"]', attr(og.description))
            .on('meta[property="og:image"]', attr(og.image))
            .on('meta[property="og:url"]', attr(og.url))
            .transform(response)
    },
} satisfies ExportedHandler<OgEnv & LiveEnv>
