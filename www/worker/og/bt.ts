/**
 * `/bt`'s cards: its traffic plot (`?p=t`: counts, share of 2019 or E-ZPass share per `?m`; by crossing or vehicle type
 * per `?g`; all time or 2020 on per `?t`; counts stacked or as lines per `?bm`; `?c`, `?v`) and its by-month plot
 * (`?p=m`: `?c`, `?v`, `?mm`, `?ma`, `?mv`), their canonical queries, meta and SVGs. The series come from `src/bt-view.ts`, which `BridgeTunnel` draws too.
 */
import { type MeanMode, type PlotMode, meanParam, modeParam, resolveMode } from 'pltly/core'
import { boolParam } from 'use-prms/core'
import {
    type BtMode, type BtSeries, type BtTimeRange, type EZPassRow, MONTHLY_TITLE, MONTHS, type StackBy, type TrafficRow,
    CROSSINGS, VEHICLE_TYPES, btCrossingSubtitle, btModeParam, btTimeRangeParam, btTypeSuffix, crossingsParam, dataEnd,
    ezpassSeries, monthlyByYear, stackAvg, stackByParam, trafficSeries, trafficTitle, vehicleTypesParam, vs2019Series,
} from '../../src/bt-view'
import type { MonthlySeries } from '../../src/monthly-view'
import { si, signedPct } from '../../src/si'
import { yearColor } from '../../src/year-color'
import { type CardMeta, type DrawnCard, sourceLabel } from './common'
import { byMonthMeans, byMonthMode, monthlyChart, monthlySummary } from './monthly'
import { type Tick, card } from './svg'
import { type TimeTrace, monthIndex, monthLabel, monthTicks, timeChart, valueTicks, yearTicks } from './timeseries'

/** The cards' header, as the page's. */
export const BT_SITE = 'PANYNJ Bridge & Tunnel Traffic'

/** The traffic plot's URL state: what the page's `useUrlState` hooks decode. */
export interface BtTrafficParams {
    mode: BtMode
    /** `?g`; E-ZPass is by crossing. */
    stackBy: StackBy
    /** `?t`, in the traffic view; the others show their own spans. */
    timeRange: BtTimeRange
    /** `?c`: the crossings selected (all, unnarrowed). */
    crossings: string[]
    /** `?v`: the vehicle types selected; E-ZPass's shares count every vehicle. */
    types: string[]
    /** `?bm`, in the traffic view: lines, or `null` for the default, a stack. The shares are always lines. */
    plotMode: PlotMode | null
}

/** The by-month plot's URL state. */
export interface BtMonthlyParams {
    crossings: string[]
    types: string[]
    /** `?mm`: a line per year, or `null` for the default, grouped bars. */
    mode: PlotMode | null
    /** `?ma`: a trailing window or none, or `null` for the default, each month's mean over every year. */
    means: MeanMode | null
    /** `?mv`: a hue per year, not shades of one. */
    hues: boolean
}

/** The traffic view's modes (`?bm`), the default first, as the page's. */
const TRAFFIC_MODES: PlotMode[] = ['stack', 'lines']

const get = (sp: URLSearchParams, key: string) => sp.get(key) ?? undefined

/** `?c`'s crossings; none (`c=`) shows all, as the page's. */
function crossingsOf(sp: URLSearchParams): string[] {
    const cs = crossingsParam.decode(get(sp, 'c'))
    return cs.length ? cs : [...CROSSINGS]
}

/** `?v`'s vehicle types; none shows all. */
function typesOf(sp: URLSearchParams): string[] {
    const ts = vehicleTypesParam.decode(get(sp, 'v'))
    return ts.length ? ts : [...VEHICLE_TYPES]
}

export function btTrafficParams(sp: URLSearchParams): BtTrafficParams {
    const mode = btModeParam.decode(get(sp, 'm'))
    return {
        mode,
        stackBy: mode === 'ezpass' ? 'crossing' : stackByParam.decode(get(sp, 'g')),
        timeRange: mode === 'traffic' ? btTimeRangeParam.decode(get(sp, 't')) : 'all',
        crossings: crossingsOf(sp),
        types: mode === 'ezpass' ? [...VEHICLE_TYPES] : typesOf(sp),
        plotMode: mode === 'traffic' && resolveMode(modeParam.decode(get(sp, 'bm')), TRAFFIC_MODES) === 'lines' ? 'lines' : null,
    }
}

const pairs = (kvs: [string, string | undefined][]): [string, string][] =>
    kvs.filter((kv): kv is [string, string] => kv[1] !== undefined)

/** The page query that shows `p` (defaults dropped), without `?p=`. */
export function btTrafficPageQuery(p: BtTrafficParams): [string, string][] {
    return pairs([
        ['bm', modeParam.encode(p.plotMode)],
        ['c', crossingsParam.encode(p.crossings)],
        ['g', stackByParam.encode(p.stackBy)],
        ['m', btModeParam.encode(p.mode)],
        ['t', btTimeRangeParam.encode(p.timeRange)],
        ['v', vehicleTypesParam.encode(p.types)],
    ])
}

export function btMonthlyParams(sp: URLSearchParams): BtMonthlyParams {
    return { crossings: crossingsOf(sp), types: typesOf(sp), mode: byMonthMode(sp), means: byMonthMeans(sp), hues: boolParam.decode(get(sp, 'mv')) }
}

export function btMonthlyPageQuery(p: BtMonthlyParams): [string, string][] {
    return pairs([
        ['c', crossingsParam.encode(p.crossings)],
        ['ma', meanParam.encode(p.means)],
        ['mm', modeParam.encode(p.mode)],
        ['mv', boolParam.encode(p.hues)],
        ['v', vehicleTypesParam.encode(p.types)],
    ])
}

/** The subtitle's crossings: a subset's names, else all of them. */
const scopeOf = (crossings: string[]) => btCrossingSubtitle(crossings) || 'All crossings'
/** The `og:title`'s, which has no header naming the site. */
const ogScopeOf = (crossings: string[]) => btCrossingSubtitle(crossings) || 'PANYNJ bridges & tunnels'

/** What the traffic card draws: the series over months (`monthIndex`) or, for E-ZPass, years; the traffic stack's
 *  12-month average (not its lines'); and the x span, as the page's range (traffic), or its data's (Plotly's autorange). */
export interface BtTrafficModel {
    series: BtSeries<number>[]
    avg: { x: number[], y: (number | null)[] } | null
    lo: number
    hi: number
}

const byMonth = (s: BtSeries): BtSeries<number> => ({ ...s, x: s.x.map(monthIndex) })

export function btTrafficModel(p: BtTrafficParams, rows: TrafficRow[], ezpass: EZPassRow[]): BtTrafficModel {
    const sel = { stackBy: p.stackBy, crossings: p.crossings, types: p.types }
    // The first of the month after the data's last: the traffic range's right edge, and the 2019 baseline's end.
    const end = monthIndex(dataEnd(rows))
    if (p.mode === 'ezpass') {
        const series = ezpassSeries(ezpass, p.crossings)
        const years = series.flatMap(s => s.x)
        // Plotly pads a range around its markers.
        return { series, avg: null, lo: Math.min(...years) - 0.4, hi: Math.max(...years) + 0.4 }
    }
    if (p.mode === 'vs2019') return { series: vs2019Series(rows, sel).map(byMonth), avg: null, lo: 2020 * 12, hi: end }
    const series = trafficSeries(rows, sel)
    return {
        series: series.map(byMonth),
        avg: p.plotMode === 'lines' ? null : { x: (series[0]?.x ?? []).map(monthIndex), y: stackAvg(series) },
        lo: p.timeRange === 'recent' ? 2019 * 12 + 11 : 2011 * 12,
        hi: end,
    }
}

/** The legend's order, top to bottom: a stack's top first (the page reverses it); else as the series come. */
const legendOrder = (p: BtTrafficParams, series: BtSeries<number>[]) => p.mode === 'traffic' ? [...series].reverse() : series

const pctLabel = (v: number) => `${(v * 100).toFixed(1)}%`

/** Shares (of 2019's month, or E-ZPass): each, or (past 3) the highest and lowest. */
function shares(head: string, es: { name: string, v: number }[]): string {
    if (es.length > 3) {
        const hi = es.reduce((a, b) => b.v > a.v ? b : a)
        const lo = es.reduce((a, b) => b.v < a.v ? b : a)
        return `${head}: highest ${hi.name} (${pctLabel(hi.v)}), lowest ${lo.name} (${pctLabel(lo.v)}).`
    }
    return `${head}: ${es.map(e => `${e.name} ${pctLabel(e.v)}`).join(', ')}.`
}

/** The latest month (or year): traffic's total, with its change from a year before and from 2019, and its busiest
 *  and quietest crossings (or each vehicle type); the shares of 2019, or of E-ZPass, per series. */
export function btTrafficSummary(p: BtTrafficParams, m: BtTrafficModel): string {
    const shown = legendOrder(p, m.series.filter(s => s.visible))
    if (!shown.length) return ''
    const last = Math.max(...shown.flatMap(s => s.x))
    const at = (s: BtSeries<number>, x: number) => {
        const i = s.x.indexOf(x)
        return i < 0 ? undefined : s.y[i]
    }
    const now = shown.flatMap(s => {
        const v = at(s, last)
        return v === undefined ? [] : [{ name: s.name, v }]
    })
    if (p.mode === 'ezpass') return shares(`${last} E-ZPass share`, now)
    const base2019 = 2019 * 12 + last % 12
    if (p.mode === 'vs2019') return shares(`${monthLabel(last)}, vs. ${monthLabel(base2019)}`, now)
    const total = (x: number) => shown.reduce((sum, s) => sum + (at(s, x) ?? 0), 0)
    const v = total(last)
    const change = (x: number) => {
        const base = total(x)
        return base ? `${signedPct(v / base - 1, 1)} vs ${monthLabel(x)}` : null
    }
    const changes = [change(last - 12), last - 12 > base2019 ? change(base2019) : null].filter(Boolean)
    const head = `${monthLabel(last)}: ${si(v)} vehicles${changes.length ? ` (${changes.join('; ')})` : ''}.`
    if (now.length < 2) return head
    if (p.stackBy === 'vehicle') return `${head} ${now.map(e => `${e.name} ${si(e.v)}`).join(', ')}.`
    const hi = now.reduce((a, b) => b.v > a.v ? b : a)
    const lo = now.reduce((a, b) => b.v < a.v ? b : a)
    return `${head} Busiest: ${hi.name} (${si(hi.v)}); quietest: ${lo.name} (${si(lo.v)}).`
}

/** The span the chart shows: its visible series' first and last months (or years) in range. */
export function btTrafficSpan(p: BtTrafficParams, m: BtTrafficModel): string {
    const xs = m.series.filter(s => s.visible).flatMap(s => s.x).filter(x => x >= m.lo && x <= m.hi)
    if (!xs.length) return ''
    const [from, to] = [Math.min(...xs), Math.max(...xs)]
    if (p.mode === 'ezpass') return from === to ? `${from}` : `${from}–${to}`
    return from === to ? monthLabel(from) : `${monthLabel(from)} – ${monthLabel(to)}`
}

export function btTrafficMeta(p: BtTrafficParams, m: BtTrafficModel): CardMeta {
    const title = trafficTitle(p.mode, p.stackBy)
    const subtitle = [scopeOf(p.crossings), p.mode === 'ezpass' ? '' : btTypeSuffix(p.types), btTrafficSpan(p, m)]
        .filter(Boolean).join(' · ')
    return {
        title,
        subtitle,
        ogTitle: `${title} · ${ogScopeOf(p.crossings)}`,
        description: [btTrafficSummary(p, m), `${subtitle}.`].filter(Boolean).join(' '),
    }
}

/** Percent ticks around `[min, max]` (ratios), at most 7 steps of a round size: the shares' axes, which Plotly
 *  autoranges (not from 0). */
export function shareTicks(min: number, max: number): Tick[] {
    const span = Math.max((max - min) * 100, 1)
    const step = [1, 2, 5, 10, 20, 25].find(s => span / s <= 7) ?? 50
    const lo = Math.floor(min * 100 / step) * step
    const hi = Math.ceil(max * 100 / step) * step
    const out: Tick[] = []
    for (let v = lo; v <= hi; v += step) out.push({ v: v / 100, label: `${v}%` })
    return out
}

/** The 12-month average line over a stack, and the 2019 baseline (the page's dark-mode colors). */
const AVG = 'rgba(255,255,255,0.7)'
const BASELINE = '#888888'

/** The chart: traffic's visible stack (and its 12-month average) or lines (`?bm`), or the shares' lines; the legend at
 *  right. */
export function btTrafficChart(p: BtTrafficParams, m: BtTrafficModel): string {
    const shown = m.series.filter(s => s.visible)
    const traces: TimeTrace[] = shown.map(s => ({ name: s.name, color: s.color, x: s.x, y: s.y, markers: p.mode === 'ezpass' }))
    const stack = p.mode === 'traffic' && p.plotMode !== 'lines'
    const legend = legendOrder(p, shown).map(s => ({ label: s.name, color: s.color, line: !stack }))
    const { lo, hi } = m
    const inRange = (x: number) => x >= lo && x <= hi
    if (p.mode === 'traffic') {
        // The y axis fits the stack's tops, or the lines' highest, from 0, as the page's.
        const tops = new Map<number, number>()
        for (const t of traces) {
            t.y.forEach((y, i) => {
                if (y && inRange(t.x[i])) tops.set(t.x[i], stack ? (tops.get(t.x[i]) ?? 0) + y : Math.max(tops.get(t.x[i]) ?? 0, y))
            })
        }
        const ys = valueTicks(Math.max(0, ...tops.values()), false)
        return timeChart({
            kind: stack ? 'stack' : 'lines',
            traces,
            overlays: m.avg ? [{ name: '12mo avg', color: AVG, x: m.avg.x, y: m.avg.y, width: 4 }] : [],
            legend,
            // The page labels years over all time, and months ("Jan '20") over 2020 on.
            x: { lo, hi, ticks: w => monthTicks(lo, hi, w, 16, p.timeRange === 'recent' ? 'month' : 'year') },
            y: { ticks: ys, lo: 0, hi: ys[ys.length - 1].v },
        })
    }
    const vals = traces.flatMap(t => t.y.filter((y, i) => y !== null && inRange(t.x[i]))) as number[]
    const vs2019 = p.mode === 'vs2019'
    // The baseline's 100% is in range too.
    const ys = vs2019 ? shareTicks(Math.min(1, ...vals), Math.max(1, ...vals)) : shareTicks(Math.min(...vals), Math.max(...vals))
    return timeChart({
        kind: 'lines',
        traces,
        overlays: vs2019 ? [{ name: '2019 baseline', color: BASELINE, x: [2020 * 12, hi], y: [1, 1], width: 2, dash: true }] : [],
        legend,
        x: { lo, hi, ticks: w => vs2019 ? monthTicks(lo, hi, w, 16, 'month') : yearTicks(lo, hi, w, 16) },
        y: { ticks: ys, lo: ys[0].v, hi: ys[ys.length - 1].v },
    })
}

/** The traffic data's last month, "YYYY-MM": the footer's. */
const lastYm = (rows: TrafficRow[]) => {
    const r = rows[rows.length - 1]
    return r && `${r.year}-${String(MONTHS.indexOf(r.month) + 1).padStart(2, '0')}`
}

export function btTrafficCard(p: BtTrafficParams, rows: TrafficRow[], ezpass: EZPassRow[]): DrawnCard {
    const m = btTrafficModel(p, rows, ezpass)
    const meta = btTrafficMeta(p, m)
    const frame = { site: BT_SITE, title: meta.title, subtitle: meta.subtitle, source: sourceLabel(lastYm(rows)) }
    return { svg: card(frame, btTrafficChart(p, m)), meta }
}

/** The by-month plot's years, colored as the page's (dark mode). */
export function btMonthlySeries(p: BtMonthlyParams, rows: TrafficRow[]): MonthlySeries[] {
    const years = monthlyByYear(rows, p.crossings, p.types)
    const lo = years[0]?.year
    const hi = years[years.length - 1]?.year
    return years.map(({ year, y }) => ({ year, name: String(year), color: yearColor(year, lo, hi, true, p.hues), y }))
}

export function btMonthlyMeta(p: BtMonthlyParams, series: MonthlySeries[]): CardMeta {
    const first = series[0]?.year
    const last = series[series.length - 1]?.year
    const years = first === undefined ? '' : first === last ? `${first}` : `${first}–${last}`
    const subtitle = [scopeOf(p.crossings), btTypeSuffix(p.types), years].filter(Boolean).join(' · ')
    return {
        title: MONTHLY_TITLE,
        subtitle,
        ogTitle: `${MONTHLY_TITLE} · ${ogScopeOf(p.crossings)}`,
        description: [monthlySummary(series, 'vehicles'), `${subtitle}.`].filter(Boolean).join(' '),
    }
}

export function btMonthlyCard(p: BtMonthlyParams, rows: TrafficRow[]): DrawnCard {
    const series = btMonthlySeries(p, rows)
    const meta = btMonthlyMeta(p, series)
    const frame = { site: BT_SITE, title: meta.title, subtitle: meta.subtitle, source: sourceLabel(lastYm(rows)) }
    return { svg: card(frame, monthlyChart(series, p.mode, p.means)), meta }
}
