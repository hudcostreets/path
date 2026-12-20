/** What every card shares: its meta's shape, its canonical query, and the labels its header and meta use. */
import type { YmRange } from '../../src/hourly-view'
import { STATIONS, type StationInfo } from '../../src/stations'

export interface CardMeta {
    /** The plot's own title (the card's header). */
    title: string
    /** The scope, and what the plot covers (the card's subtitle). */
    subtitle: string
    /** `og:title`: the plot's title and its scope. */
    ogTitle: string
    /** `og:description`: a summary of the card's numbers, then the subtitle. */
    description: string
}

/** A card's SVG and its page's meta. */
export interface DrawnCard {
    svg: string
    meta: CardMeta
}

/** `pairs` as a query string, keys sorted; commas stay literal (`?ym=25-06,26-05`: the page decodes it as it does `%2C`, and it reads better in a shared link), and an empty value leaves a bare key (`?hw`, as the page writes it). */
export function sortedQuery(pairs: [string, string][]): string {
    const sorted = [...pairs].sort(([a], [b]) => a < b ? -1 : 1)
    return new URLSearchParams(sorted).toString().replace(/%2C/g, ',').replace(/=(?=&|$)/g, '')
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2025-06" → "Jun 2025". */
export function monthName(ym: string): string {
    const [y, m] = ym.split('-').map(Number)
    return `${MONTHS[m - 1]} ${y}`
}

export function rangeLabel(r: YmRange | undefined): string {
    if (!r) return ''
    return r.from === r.to ? monthName(r.from) : `${monthName(r.from)} – ${monthName(r.to)}`
}

/** The stations a view covers: a station page's, all, or a filter's (up to three names, else a count). */
export function scopeLabel({ station, stations }: { station?: StationInfo, stations: string[] }): string {
    if (station) return station.title
    if (stations.length === 0 || stations.length === STATIONS.length) return 'All PATH stations'
    if (stations.length <= 3) return stations.join(', ')
    return `${stations.length} stations`
}

/** The footer's source: the data's last month. */
export function sourceLabel(lastYm: string | undefined): string {
    return lastYm ? `PANYNJ data through ${monthName(lastYm)}` : 'PANYNJ monthly reports'
}
