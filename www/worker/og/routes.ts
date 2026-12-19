/**
 * Page URL → its OG meta, and card URL → the card to draw. A page with a carded section in `?p=` (`src/sections.ts`)
 * gets that section's card; any other page keeps its route's static meta (`src/route-meta.ts`).
 */
import { ORIGIN, routeMeta } from '../../src/route-meta'
import { SECTION_KEY, routeSections, sectionCode, sectionId } from '../../src/sections'
import { type StationInfo, resolveSlug } from '../../src/stations'
import { type HourlyMeta, type HourlyParams, hourlyCardQuery, hourlyPageQuery, hourlyParams, sortedQuery } from './hourly'

export interface OgMeta {
    title: string
    description: string
    image: string
    url: string
}

/** A section's card, as the page URL shows it. Only the hourly plot has one so far. */
export interface PageCard {
    kind: 'hourly'
    params: HourlyParams
}

const STATION_PATH = /^\/station\/([^/]+)\/?$/

export function stationOfPath(pathname: string): StationInfo | undefined {
    const m = STATION_PATH.exec(pathname)
    return m ? resolveSlug(m[1]).info : undefined
}

/** The card for the section in a page URL's `?p=`, if it has one. */
export function pageCard(url: URL): PageCard | null {
    const value = url.searchParams.get(SECTION_KEY)
    const section = value && sectionId(value)
    if (!section || !routeSections(url.pathname).includes(section)) return null
    if (section !== 'hourly') return null
    const station = stationOfPath(url.pathname)
    if (url.pathname !== '/' && !station) return null
    return { kind: 'hourly', params: hourlyParams(url.searchParams, station) }
}

/** `/og/hourly.png?…`: the card's image URL. */
export function cardUrl(origin: string, c: PageCard): string {
    const q = hourlyCardQuery(c.params)
    return `${origin}/og/${c.kind}.png${q ? `?${q}` : ''}`
}

/** The page that shows `c`: its route, the params its plot reads (defaults dropped, sorted), and the section. */
export function cardPageUrl(origin: string, c: PageCard): string {
    const path = c.params.station ? `/station/${c.params.station.slug}` : '/'
    return `${origin}${path}?${sortedQuery([...hourlyPageQuery(c.params), [SECTION_KEY, sectionCode(c.kind)]])}`
}

/** `/og/<kind>.png?…` → the card it draws; `null` for an unknown kind or station. */
export function parseCardUrl(url: URL): PageCard | null {
    if (url.pathname !== '/og/hourly.png') return null
    const slug = url.searchParams.get('st')
    const station = slug ? resolveSlug(slug).info : undefined
    if (slug && !station) return null
    return { kind: 'hourly', params: hourlyParams(url.searchParams, station) }
}

/** A route's static meta, its URLs on `origin` (so a dev tier's pages point at its own images). */
export function routeOgMeta(url: URL): OgMeta {
    const m = routeMeta(url.pathname)
    return {
        title: m.ogTitle,
        description: m.description,
        image: m.ogImage.replace(ORIGIN, url.origin),
        url: url.origin + m.path,
    }
}

/** A carded page's meta: the card's title and description (`meta`, when the data loaded), image and page URL. */
export function cardOgMeta(url: URL, c: PageCard, meta: HourlyMeta | null): OgMeta {
    const base = routeOgMeta(url)
    return {
        title: meta?.ogTitle ?? base.title,
        description: meta?.description ?? base.description,
        image: cardUrl(url.origin, c),
        url: cardPageUrl(url.origin, c),
    }
}
