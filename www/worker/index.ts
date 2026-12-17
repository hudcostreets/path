/**
 * FE Worker (Workers + static Assets): serves the SPA from `env.ASSETS`, stamps OG meta into HTML responses per page
 * and section, and draws the cards those point at (`/og/<kind>.png`; `specs/section-dogi.md`).
 *
 * `run_worker_first` (`wrangler.toml`) sends only page routes and `/og/*` here; assets and data skip the Worker.
 */
import { loadHourly } from './og/data'
import { hourlyCard } from './og/hourly'
import { reviewPage } from './og/review'
import { type OgMeta, cardOgMeta, pageCard, routeOgMeta } from './og/routes'
import { type OgEnv, serveCard } from './og/serve'

async function resolveOgMeta(url: URL): Promise<OgMeta> {
    const c = pageCard(url)
    if (!c) return routeOgMeta(url)
    // The image and title stand without the data; the description summarizes it.
    const meta = await loadHourly().then(data => hourlyCard(c.params, data).meta).catch(e => {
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
            return reviewPage(url.origin, await loadHourly())
        }

        const response = await env.ASSETS.fetch(request)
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
} satisfies ExportedHandler<OgEnv>
