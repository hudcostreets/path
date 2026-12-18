/**
 * The hourly plot's card: the view a page URL shows (`?hg`, `?hd`, `?hx`, `?hw`, `?hm`, `?ho`, `?s`, `?d`, `?ym`, or a
 * station page),
 * its canonical query, its meta (title, description), and its SVG. The series come from `src/hourly-view.ts`, which
 * `HourlyPlot` draws too.
 */
import { DAY_TYPES as PICKER_DAY_TYPES, dayTypesParam } from '../../src/dayTypes'
import { HOUR_LABELS, WEEK_SEGMENTS } from '../../src/hour-of-week'
import {
    type Direction, type GroupBy, type HourlyRow, type HourlySeries, type HourlyView, type YmRange,
    PICKER_TO_RAW, barOffset, directionParam, groupByParam, hourlyLayout, hourlyMarks, hourlyModes, hourlyOrderKind,
    hourlyOrderParam, hourlySeries, hourlyTitle, lastMonthsRange, rangeInData, splitWeekendParam, stationGroupByParam,
    weekendSplittable, xAxisParam,
} from '../../src/hourly-view'
import { type PlotMode, type SeriesOrder, modeParam } from '../../src/series-order'
import { STATIONS, type StationInfo, stationsParam, toShortName } from '../../src/stations'
import { defaultYmRange, ymRangeParam } from '../../src/ymRange'
import { si } from '../../src/si'
import { BG, BODY, MUTED, card, legendColumn, legendWidth, polyline, rect, text, vline, yAxis } from './svg'

/** The hourly plot's URL state on a page: what the page's `useUrlState` hooks decode. */
export interface HourlyParams {
    /** A station page's station; the home page has none. */
    station?: StationInfo
    groupBy: GroupBy
    direction: Direction
    week: boolean
    /** Canonical names (`?s=`, home only); every station when unfiltered. */
    stations: string[]
    /** The picker's day types (`?d=`): weekday / weekend / holiday. */
    dayTypes: string[]
    /** `?hw`, where the view can split its weekend (`weekendSplittable`); else `false`. */
    splitWeekend: boolean
    /** `?ym=` (home only); `null`: the page's default (`defaultYmRange`). */
    ym: YmRange | null
    /** `?hm`, where the view allows it and it isn't the view's default (`hourlyModes`); else `null`. */
    mode: PlotMode | null
    /** `?ho`, where its kind is the view's (`hourlyOrderKind`); else `null`. */
    order: SeriesOrder | null
}

/** What a card reads: `hourly.pqt`'s rows, and the months the home page's default range comes from. */
export interface HourlyData {
    rows: HourlyRow[]
    /** `entries_vs_exits.pqt`'s first and last months: its plot reports them to the page first (it's ~15× smaller
     *  than `hourly.pqt`, the map's source), so they set the page's default `?ym=`. */
    homeMonths: YmRange
}

const get = (sp: URLSearchParams, key: string) => sp.get(key) ?? undefined

/** A page's hourly params from its query (and its station, on a station page). */
export function hourlyParams(sp: URLSearchParams, station?: StationInfo): HourlyParams {
    const decoded = (station ? stationGroupByParam : groupByParam).decode(get(sp, 'hg'))
    // Station pages have no BY STATION view (`HourlyPlot` falls back to day types).
    const groupBy = station && decoded === 'station' ? 'daytype' : decoded
    const week = xAxisParam.decode(get(sp, 'hx')) === 'week'
    const dayTypes = dayTypesParam.decode(get(sp, 'd'))
    const ym = station ? null : ymRangeParam.decode(get(sp, 'ym'))
    const modes = hourlyModes({ groupBy, week })
    const mode = modeParam.decode(get(sp, 'hm'))
    const order = hourlyOrderParam.decode(get(sp, 'ho'))
    return {
        station,
        groupBy,
        direction: directionParam.decode(get(sp, 'hd')),
        week,
        stations: station ? [station.station] : stationsParam.decode(get(sp, 's')),
        dayTypes,
        splitWeekend: splitWeekendParam.decode(get(sp, 'hw'))
            && weekendSplittable({ groupBy, week, dayTypes: dayTypes.flatMap(d => PICKER_TO_RAW[d] ?? []) }),
        ym: ym && { from: ym[0], to: ym[1] },
        mode: mode && mode !== modes[0] && modes.includes(mode) ? mode : null,
        order: order?.kind === hourlyOrderKind(groupBy) ? order : null,
    }
}

/** The page query that shows `p` (defaults dropped, keys sorted), without `?p=` or the station (a path segment). */
export function hourlyPageQuery(p: HourlyParams): [string, string][] {
    const pairs: [string, string | undefined][] = [
        ['d', dayTypesParam.encode(p.dayTypes)],
        ['hd', directionParam.encode(p.direction)],
        ['hg', (p.station ? stationGroupByParam : groupByParam).encode(p.groupBy)],
        ['hm', modeParam.encode(p.mode)],
        ['ho', hourlyOrderParam.encode(p.order)],
        ['hw', splitWeekendParam.encode(p.splitWeekend)],
        ['hx', xAxisParam.encode(p.week ? 'week' : 'day')],
        ['s', p.station ? undefined : stationsParam.encode(p.stations)],
        ['ym', p.ym ? ymRangeParam.encode([p.ym.from, p.ym.to]) : undefined],
    ]
    return pairs.filter((kv): kv is [string, string] => kv[1] !== undefined)
}

/** `pairs` as a query string, keys sorted; commas stay literal (`?ym=25-06,26-05`: the page decodes it as it does `%2C`, and it reads better in a shared link), and an empty value leaves a bare key (`?hw`, as the page writes it). */
export function sortedQuery(pairs: [string, string][]): string {
    const sorted = [...pairs].sort(([a], [b]) => a < b ? -1 : 1)
    return new URLSearchParams(sorted).toString().replace(/%2C/g, ',').replace(/=(?=&|$)/g, '')
}

/** The card's query: the page's, plus `st=<slug>` for a station page. */
export function hourlyCardQuery(p: HourlyParams): string {
    const pairs = hourlyPageQuery(p)
    if (p.station) pairs.push(['st', p.station.slug])
    return sortedQuery(pairs)
}

/** The range a page averages over: `?ym=`, else the home page's default (`PathPlots`), or a station page's last year
 *  of hourly data (`HourlyPlot`). */
export function hourlyRange(p: HourlyParams, { rows, homeMonths }: HourlyData): YmRange | undefined {
    if (p.ym) return p.ym
    if (p.station) return lastMonthsRange(rows, 12)
    const [from, to] = defaultYmRange([homeMonths.from, homeMonths.to])
    return { from, to }
}

/** What the plot draws for `p`. */
export function hourlyView(p: HourlyParams, data: HourlyData): HourlyView {
    const dateRange = hourlyRange(p, data)
    return {
        groupBy: p.groupBy,
        direction: p.direction,
        week: p.week,
        // An empty filter means every station, as on the page.
        stations: (p.stations.length ? p.stations : [...STATIONS]).map(s => toShortName(s)!),
        dayTypes: p.dayTypes.flatMap(d => PICKER_TO_RAW[d] ?? []),
        dateRange,
        splitWeekend: p.splitWeekend,
        mode: p.mode,
        order: p.order,
    }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2025-06" → "Jun 2025". */
export function monthName(ym: string): string {
    const [y, m] = ym.split('-').map(Number)
    return `${MONTHS[m - 1]} ${y}`
}

/** The stations a view covers: all, a station page's, or a filter's (up to three names, else a count). */
export function scopeLabel(p: HourlyParams): string {
    if (p.station) return p.station.title
    if (p.stations.length === 0 || p.stations.length === STATIONS.length) return 'All PATH stations'
    if (p.stations.length <= 3) return p.stations.join(', ')
    return `${p.stations.length} stations`
}

const DAY_TYPE_PLURALS: Record<string, string> = { weekday: 'Weekdays', weekend: 'Weekends', holiday: 'Holidays' }

/** The picker's day types, in picker order; the week axis leaves holidays out. */
export function dayTypesLabel(p: HourlyParams): string {
    const shown = PICKER_DAY_TYPES.filter(d => p.dayTypes.includes(d) && !(p.week && d === 'holiday'))
    return shown.map(d => DAY_TYPE_PLURALS[d]).join(' + ')
}

export function rangeLabel(r: YmRange | undefined): string {
    if (!r) return ''
    return r.from === r.to ? monthName(r.from) : `${monthName(r.from)} – ${monthName(r.to)}`
}

/** "8am", "12pm"; on the week axis, prefixed with the day ("Mon–Fri 8am"). */
export function hourName(i: number, week: boolean): string {
    const h = i % 24
    const name = `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`
    return week ? `${WEEK_SEGMENTS[Math.floor(i / 24)].label} ${name}` : name
}

/** The index of the largest (`sign` 1) or smallest (`sign` -1) non-null value. */
function argExtreme(ys: (number | null)[], sign: 1 | -1): number {
    let best = -1
    ys.forEach((y, i) => {
        if (y !== null && (best < 0 || sign * y > sign * ys[best]!)) best = i
    })
    return best
}

/** One sentence on the series' peaks: the stacked total's busiest and quietest hours, or each series' peak. */
export function hourlySummary(v: HourlyView, series: HourlySeries[]): string {
    const unit = v.groupBy === 'direction' ? '' : ` ${v.direction === 'entry' ? 'entries' : 'exits'}`
    const { mode, display } = hourlyLayout(series, v)
    // In the legend's order.
    const active = display.flatMap(name => series.filter(s => s.name === name && s.active))
    if (mode === 'stack') {
        const totals = active[0]?.y.map((_, i) => {
            const ys = active.map(s => s.y[i]).filter((y): y is number => y !== null)
            return ys.length ? ys.reduce((a, b) => a + b, 0) : null
        }) ?? []
        const hi = argExtreme(totals, 1)
        const lo = argExtreme(totals, -1)
        if (hi < 0) return ''
        return `Busiest hour: ${hourName(hi, v.week)} (${si(totals[hi]!)}${unit}); quietest: ${hourName(lo, v.week)} (${si(totals[lo]!)}).`
    }
    const peaks = active.map(s => {
        const i = argExtreme(s.y, 1)
        return i < 0 ? null : `${s.name} ${hourName(i, v.week)} (${si(s.y[i]!)})`
    }).filter(Boolean)
    return peaks.length ? `Peaks: ${peaks.join(', ')}.` : ''
}

export interface HourlyMeta {
    /** The plot's own title (the card's header). */
    title: string
    /** The scope, date range and day types (the card's subtitle). */
    subtitle: string
    /** `og:title`: the plot's title and its scope. */
    ogTitle: string
    /** `og:description`: the peaks, then the subtitle. */
    description: string
}

/** `shown`: the months the series average (`rangeInData`), which the subtitle names. */
export function hourlyMeta(p: HourlyParams, v: HourlyView, series: HourlySeries[], shown: YmRange | undefined): HourlyMeta {
    const title = hourlyTitle(v)
    const scope = scopeLabel(p)
    const subtitle = [scope, rangeLabel(shown), dayTypesLabel(p)].filter(Boolean).join(' · ')
    const summary = hourlySummary(v, series)
    return {
        title,
        subtitle,
        ogTitle: `${title} · ${scope}`,
        description: [summary, `${subtitle}.`].filter(Boolean).join(' '),
    }
}

/** X labels: every 3 hours on the day axis; every 6 on the week axis, with the days under their segments. */
function xLabels(week: boolean): { at: number, label: string }[] {
    const n = week ? 72 : 24
    const every = week ? 6 : 3
    return Array.from({ length: n / every }, (_, k) => ({ at: k * every, label: HOUR_LABELS[(k * every) % 24] }))
}

const LABEL = 16
const LEGEND = 18
/** The peak/trough labels over bars (`hourlyMarks`), and the room one needs above its bar. */
const MARK = 15
const MARK_ROOM = MARK + 8
/** Between the week axis's day segments (the page's `rgba(128, 128, 128, 0.6)` over its dark background). */
const DIVIDER = "#585c62"

/** The card's chart: 24 (or 72) hour slots of bars (stacked or grouped) or lines, in the page's mode and order
 * (`hourlyLayout`), with each day's peaks and trough labelled (`hourlyMarks`, as the page labels them). */
export function hourlyChart(v: HourlyView, series: HourlySeries[]): string {
    const { mode, display, traces } = hourlyLayout(series, v)
    const shown = traces.filter(s => s.active)
    const stack = mode === 'stack'
    const n = v.week ? 72 : 24
    const legendItems = display.flatMap(name => shown.filter(s => s.name === name).map(s => ({ label: s.name, color: s.color })))
    const legendW = legendWidth(legendItems.map(it => it.label), LEGEND)
    const chartW = BODY.w - legendW - 28
    const max = stack
        ? Math.max(0, ...Array.from({ length: n }, (_, i) => shown.reduce((sum, s) => sum + (s.y[i] ?? 0), 0)))
        : Math.max(0, ...shown.flatMap(s => s.y.map(y => y ?? 0)))
    const xLabelH = LABEL + 14 + (v.week ? LABEL + 10 : 0)
    // Room over the tallest bar for its label, below the subtitle.
    const plotH = BODY.h - xLabelH
    const ax = yAxis(max * plotH / (plotH - MARK_ROOM), BODY.x, BODY.y, chartW, BODY.h, LABEL, xLabelH)
    const slot = ax.plotW / n
    const out: string[] = [ax.svg]
    const bar = (x: number, w: number, v0: number, v1: number, color: string) =>
        rect(x, ax.yOf(v1), w, ax.yOf(v0) - ax.yOf(v1), color)
    for (let i = 0; i < n && mode !== 'lines'; i++) {
        const x0 = ax.plotX + i * slot
        if (stack) {
            const w = slot * 0.8
            let base = 0
            for (const s of shown) {
                const y = s.y[i]
                if (y) out.push(bar(x0 + (slot - w) / 2, w, base, base + y, s.color))
                base += y ?? 0
            }
        } else {
            const inner = slot * 0.8
            const w = inner / Math.max(shown.length, 1)
            shown.forEach((s, j) => {
                const y = s.y[i]
                if (y) out.push(bar(x0 + (slot - inner) / 2 + j * w, Math.max(w - (w > 4 ? 1 : 0), 1), 0, y, s.color))
            })
        }
    }
    if (mode === 'lines') {
        // Each run of values (a week-axis day type's own days) as one line; later traces over earlier ones.
        for (const s of shown) {
            let run: [number, number][] = []
            const flush = () => {
                if (run.length > 1) out.push(polyline(run, s.color, 3))
                run = []
            }
            s.y.forEach((y, i) => {
                if (y === null) flush()
                else run.push([ax.plotX + (i + 0.5) * slot, ax.yOf(y)])
            })
            flush()
        }
    }
    // Over all the bars, so a trough's label (wider than its bar) isn't covered by a taller neighbor.
    const order = traces.flatMap((s, k) => s.active ? [k] : [])
    for (const m of hourlyMarks(traces, { week: v.week, mode })) {
        const off = mode === 'group' ? barOffset(order.indexOf(m.s), order.length) : 0
        const x = ax.plotX + (m.i + 0.5 + off) * slot
        out.push(text(x, ax.yOf(m.y) - 6, si(m.y), MARK, { anchor: 'middle', weight: 600, halo: BG }))
    }
    const labelY = ax.baseY + LABEL + 8
    for (const { at, label } of xLabels(v.week)) {
        out.push(text(ax.plotX + (at + 0.5) * slot, labelY, label, LABEL, { fill: MUTED, anchor: 'middle' }))
    }
    if (v.week) {
        WEEK_SEGMENTS.forEach(({ label }, d) => {
            if (d > 0) out.push(vline(ax.plotX + d * 24 * slot, BODY.y, ax.baseY + xLabelH, DIVIDER))
            out.push(text(ax.plotX + (d * 24 + 12) * slot, labelY + LABEL + 10, label, LABEL, { fill: MUTED, anchor: 'middle', weight: 600 }))
        })
    }
    out.push(legendColumn(legendItems, BODY.x + BODY.w - legendW, BODY.y, LEGEND, Math.min(30, BODY.h / Math.max(legendItems.length, 1))))
    return out.join('')
}

/** The whole card, and its meta; the footer names the hourly data's last month. */
export function hourlyCard(p: HourlyParams, data: HourlyData): { svg: string, meta: HourlyMeta } {
    const { rows } = data
    const v = hourlyView(p, data)
    const series = hourlySeries(rows, v)
    const meta = hourlyMeta(p, v, series, v.dateRange && rangeInData(rows, v.dateRange))
    const last = lastMonthsRange(rows, 1)
    const source = last ? `PANYNJ data through ${monthName(last.to)}` : 'PANYNJ monthly reports'
    return { svg: card({ title: meta.title, subtitle: meta.subtitle, source }, hourlyChart(v, series)), meta }
}
