/**
 * Page URL → its OG meta, and card URL → the card to draw. A page with a carded section in `?p=` (`src/sections.ts`)
 * gets that section's card; any other page keeps its route's static meta (`src/route-meta.ts`).
 */
import { ORIGIN, routeMeta } from '../../src/route-meta'
import { SECTION_KEY, routeSections, sectionCode, sectionId } from '../../src/sections'
import { type StationInfo, resolveSlug } from '../../src/stations'
import { type CardMeta, sortedQuery } from './common'
import { type EveParams, eveParams, evePageQuery } from './eve'
import { type HourlyParams, hourlyPageQuery, hourlyParams } from './hourly'
import { type MonthlyParams, monthlyPageQuery, monthlyParams } from './monthly'
import { type RidesParams, ridesPageQuery, ridesParams } from './rides'
import { type RankParams, type RecoveryParams, rankPageQuery, rankParams, recoveryPageQuery, recoveryParams } from './station'

export interface OgMeta {
    title: string
    description: string
    image: string
    url: string
}

/** A section's card, as the page URL shows it; its kind is the section's id (`/og/<kind>.png`). The home page cards
 *  its rides, monthly and hourly plots and entries-vs-exits bars; a station page its recovery, rides, rank, monthly
 *  and hourly plots. */
export type PageCard =
    | { kind: 'hourly', params: HourlyParams }
    | { kind: 'monthly', params: MonthlyParams }
    | { kind: 'eve-bars', params: EveParams }
    | { kind: 'rides', params: RidesParams }
    | { kind: 'recovery', params: RecoveryParams }
    | { kind: 'rank', params: RankParams }

const STATION_PATH = /^\/station\/([^/]+)\/?$/

export function stationOfPath(pathname: string): StationInfo | undefined {
    const m = STATION_PATH.exec(pathname)
    return m ? resolveSlug(m[1]).info : undefined
}

/** Section `kind`'s card for a query, on a station's page or (without `station`) the home page; `null` if it has
 *  none there. */
function cardOf(kind: string, sp: URLSearchParams, station?: StationInfo): PageCard | null {
    switch (kind) {
        case 'hourly': return { kind, params: hourlyParams(sp, station) }
        case 'monthly': return { kind, params: monthlyParams(sp, station) }
        case 'eve-bars': return station ? null : { kind, params: eveParams(sp) }
        case 'rides': return { kind, params: ridesParams(sp, station) }
        case 'recovery': return station ? { kind, params: recoveryParams(sp, station) } : null
        case 'rank': return station ? { kind, params: rankParams(sp, station) } : null
        default: return null
    }
}

/** The card for the section in a page URL's `?p=`, if it has one. */
export function pageCard(url: URL): PageCard | null {
    const value = url.searchParams.get(SECTION_KEY)
    const section = value && sectionId(value)
    if (!section || !routeSections(url.pathname).includes(section)) return null
    const station = stationOfPath(url.pathname)
    if (url.pathname !== '/' && !station) return null
    return cardOf(section, url.searchParams, station)
}

/** The page query that shows `c` (defaults dropped, keys sorted), without `?p=` or the station (a path segment). */
function pageQuery(c: PageCard): [string, string][] {
    switch (c.kind) {
        case 'hourly': return hourlyPageQuery(c.params)
        case 'monthly': return monthlyPageQuery(c.params)
        case 'eve-bars': return evePageQuery(c.params)
        case 'rides': return ridesPageQuery(c.params)
        case 'recovery': return recoveryPageQuery(c.params)
        case 'rank': return rankPageQuery(c.params)
    }
}

function cardStation(c: PageCard): StationInfo | undefined {
    return c.kind === 'eve-bars' ? undefined : c.params.station
}

/** The card's query: the page's, plus `st=<slug>` for a station page. */
export function cardQuery(c: PageCard): string {
    const pairs = pageQuery(c)
    const station = cardStation(c)
    if (station) pairs.push(['st', station.slug])
    return sortedQuery(pairs)
}

/** `/og/<kind>.png?…`: the card's image URL. */
export function cardUrl(origin: string, c: PageCard): string {
    const q = cardQuery(c)
    return `${origin}/og/${c.kind}.png${q ? `?${q}` : ''}`
}

/** The page that shows `c`: its route, the params its plot reads (defaults dropped, sorted), and the section. */
export function cardPageUrl(origin: string, c: PageCard): string {
    const station = cardStation(c)
    const path = station ? `/station/${station.slug}` : '/'
    return `${origin}${path}?${sortedQuery([...pageQuery(c), [SECTION_KEY, sectionCode(c.kind)]])}`
}

const CARD_PATH = /^\/og\/([a-z-]+)\.png$/

/** `/og/<kind>.png?…` → the card it draws; `null` for an unknown kind or station, or a kind a station page lacks. */
export function parseCardUrl(url: URL): PageCard | null {
    const m = CARD_PATH.exec(url.pathname)
    if (!m) return null
    const slug = url.searchParams.get('st')
    const station = slug ? resolveSlug(slug).info : undefined
    if (slug && !station) return null
    return cardOf(m[1], url.searchParams, station)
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
export function cardOgMeta(url: URL, c: PageCard, meta: CardMeta | null): OgMeta {
    const base = routeOgMeta(url)
    return {
        title: meta?.ogTitle ?? base.title,
        description: meta?.description ?? base.description,
        image: cardUrl(url.origin, c),
        url: cardPageUrl(url.origin, c),
    }
}
