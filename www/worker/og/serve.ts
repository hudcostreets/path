/**
 * `GET /og/<kind>.png?…`: the card for a view (`routes.ts`), drawn from the deploy's data (`data.ts`; `hourly.ts`,
 * `monthly.ts`, `eve.ts`, `rides.ts`, `station.ts`, `bt.ts`), rasterized (`render.ts`), and cached at the colo per deployed version (a data deploy is a
 * new version, so a card never outlives its data). Any failure redirects to the site's static card: an unfurl never
 * shows a broken image.
 */
import RESVG from '@resvg/resvg-wasm/index_bg.wasm'
import type { DrawnCard } from './common'
import { btMonthlyCard, btTrafficCard } from './bt'
import { loadBtEzpass, loadBtTraffic, loadEve, loadHourly, loadMonthly, loadRides } from './data'
import { eveCard } from './eve'
import { hourlyCard } from './hourly'
import { monthlyCard } from './monthly'
import { ridesCard } from './rides'
import { rankCard, recoveryCard } from './station'
import { ensureWasm, FONT_FILES, svgToPng } from './render'
import { type PageCard, parseCardUrl } from './routes'

export interface OgEnv {
    ASSETS: Fetcher
    CF_VERSION_METADATA?: { id: string }
}

/** The site's static card (the `path-data months` stage's plot). */
export const STATIC_CARD = '/og.png'

let fontsP: Promise<Uint8Array[]> | null = null

function fonts(env: OgEnv, origin: string): Promise<Uint8Array[]> {
    fontsP ??= Promise.all(FONT_FILES.map(async f => {
        const res = await env.ASSETS.fetch(new Request(new URL(f, origin)))
        const type = res.headers.get('content-type') ?? ''
        // A missing asset resolves to the SPA shell (200 `text/html`), not a 404.
        if (!res.ok || type.startsWith('text/html')) throw new Error(`${f}: HTTP ${res.status} ${type}`)
        return new Uint8Array(await res.arrayBuffer())
    })).catch(e => {
        fontsP = null
        throw e
    })
    return fontsP
}

/** One day: a data deploy replaces it sooner (new version, new cache key). */
const MAX_AGE = 86400

/** A card's SVG and its page's meta, from the data its plot reads. */
export async function drawCard(c: PageCard): Promise<DrawnCard> {
    switch (c.kind) {
        case 'hourly': return hourlyCard(c.params, await loadHourly())
        case 'monthly': return monthlyCard(c.params, await loadMonthly())
        case 'eve-bars': return eveCard(c.params, await loadEve())
        case 'rides': return ridesCard(c.params, await loadRides())
        case 'recovery': return recoveryCard(c.params, await loadRides())
        case 'rank': return rankCard(c.params, await loadRides())
        case 'bt-traffic': {
            const [rows, ezpass] = await Promise.all([loadBtTraffic(), loadBtEzpass()])
            return btTrafficCard(c.params, rows, ezpass)
        }
        case 'bt-monthly': return btMonthlyCard(c.params, await loadBtTraffic())
    }
}

/** The SVG for a card URL; `null` if it names no card. */
export async function cardSvg(url: URL): Promise<string | null> {
    const c = parseCardUrl(url)
    return c && (await drawCard(c)).svg
}

export async function serveCard(request: Request, env: OgEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    const key = new URL(url)
    key.searchParams.set('_v', env.CF_VERSION_METADATA?.id ?? 'dev')
    const cache = caches.default
    const hit = await cache.match(key.toString())
    if (hit) return hit
    const fallback = new URL(STATIC_CARD, url.origin).toString()
    try {
        const [svg, fontBufs] = await Promise.all([cardSvg(url), fonts(env, url.origin), ensureWasm(RESVG)])
        if (!svg) return Response.redirect(fallback, 302)
        const res = new Response(svgToPng(svg, fontBufs), {
            headers: { 'content-type': 'image/png', 'cache-control': `public, max-age=${MAX_AGE}` },
        })
        ctx.waitUntil(cache.put(key.toString(), res.clone()))
        return res
    } catch (e) {
        console.error(`og card ${url.pathname}${url.search}:`, e)
        return new Response(null, { status: 302, headers: { location: fallback, 'cache-control': 'public, max-age=300' } })
    }
}
