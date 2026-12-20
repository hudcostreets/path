/**
 * The rides plot's card (`?p=r`): the home page's view (`?m`, `?g`, `?t`, `?rm`, `?ro`, `?rw`, `?s`, `?d`; recovery's
 * `?b`, `?x`) or a station page's (`?m`, `?t`, `?rm`, `?ro`, `?rw`, `?d`), its canonical query, its meta, and its SVG.
 * The series come from `src/rides-view.ts`, which `RidesPlot` and `StationPage` draw too.
 */
import { type PlotMode, modeParam } from 'pltly/core'
import { boolParam } from 'use-prms/core'
import { computeBaselines, noteExclusions } from '../../src/baselines'
import { DAY_TYPES, WEEKEND, dayTypesLabel, dayTypesParam } from '../../src/dayTypes'
import { PLOT_NOTES, exclNotesParam } from '../../src/plot-notes'
import { ridesModes, ridesOrderParam } from '../../src/rides-modes'
import {
    type GroupBy, type Metric, type ProcessedData, type RidesModel, type RidesSeries, type TimeRange,
    DEFAULT_BASELINE_YEARS, baselineLabel, baselineYearsParam, countMetric, groupByParam, metricParam, ridesModel,
    ridesTitle, timeRangeParam,
} from '../../src/rides-view'
import type { SeriesOrder } from '../../src/series-order'
import { si, signedPct } from '../../src/si'
import { stationRidesSubtitle, stationRidesTitle } from '../../src/station-view'
import { type StationInfo, stationsParam } from '../../src/stations'
import { type CardMeta, type DrawnCard, scopeLabel, sourceLabel } from './common'
import { card } from './svg'
import { type TimeTrace, dayIndex, monthIndex, monthLabel, monthTicks, timeChart, valueTicks } from './timeseries'

/** The rides plot's URL state on a page: what the page's `useUrlState` hooks decode. */
export interface RidesParams {
    /** A station page's station; the home page has none. */
    station?: StationInfo
    /** A station page offers avg and total (`countMetric`). */
    metric: Metric
    /** A station page's is by day type. */
    groupBy: GroupBy
    /** Canonical names (`?s=`, home only); every station when unfiltered. */
    stations: string[]
    /** The picker's day types (`?d=`). */
    dayTypes: string[]
    /** `?t=`; recovery always shows 2020 on, and leaves this at its default. */
    timeRange: TimeRange
    /** `?b=` (home, recovery only); else the default. */
    baselineYears: number
    /** `?x=`'s notes, whose months recovery's baseline leaves out (home, recovery only); else all of them. */
    excl: string[]
    /** `?rm`, where the view allows it and it isn't the view's default (`ridesModes`); else `null`. */
    mode: PlotMode | null
    /** `?ro`, where its kind is the view's (stations', or day types'); else `null`. */
    order: SeriesOrder | null
    /** `?rw`, by day type with both weekend days selected; else `false`. */
    splitWeekend: boolean
}

const get = (sp: URLSearchParams, key: string) => sp.get(key) ?? undefined

const ALL_NOTES = exclNotesParam.decode(undefined)

/** A page's rides params from its query (and its station, on a station page: by day type, avg or total). */
export function ridesParams(sp: URLSearchParams, station?: StationInfo): RidesParams {
    const decoded = metricParam.decode(get(sp, 'm'))
    const metric = station ? countMetric(decoded) : decoded
    const groupBy = station ? 'daytype' : groupByParam.decode(get(sp, 'g'))
    const pct = metric === 'pct2019'
    const dayTypes = dayTypesParam.decode(get(sp, 'd'))
    const modes = ridesModes(groupBy, metric)
    const mode = modeParam.decode(get(sp, 'rm'))
    const order = ridesOrderParam.decode(get(sp, 'ro'))
    return {
        station,
        metric,
        groupBy,
        stations: station ? [station.station] : stationsParam.decode(get(sp, 's')),
        dayTypes,
        timeRange: pct ? 'all' : timeRangeParam.decode(get(sp, 't')),
        baselineYears: pct ? baselineYearsParam.decode(get(sp, 'b')) : DEFAULT_BASELINE_YEARS,
        excl: pct ? exclNotesParam.decode(get(sp, 'x')) : ALL_NOTES,
        mode: mode && mode !== modes[0] && modes.includes(mode) ? mode : null,
        order: order?.kind === (groupBy === 'station' ? 's' : 'd') ? order : null,
        splitWeekend: boolParam.decode(get(sp, 'rw')) && groupBy === 'daytype' && WEEKEND.every(d => dayTypes.includes(d)),
    }
}

/** The page query that shows `p` (defaults dropped), without `?p=` or the station (a path segment). */
export function ridesPageQuery(p: RidesParams): [string, string][] {
    const pairs: [string, string | undefined][] = [
        ['b', baselineYearsParam.encode(p.baselineYears)],
        ['d', dayTypesParam.encode(p.dayTypes)],
        ['g', p.station ? undefined : groupByParam.encode(p.groupBy)],
        ['m', metricParam.encode(p.metric)],
        ['rm', modeParam.encode(p.mode)],
        ['ro', ridesOrderParam.encode(p.order)],
        ['rw', boolParam.encode(p.splitWeekend)],
        ['s', p.station ? undefined : stationsParam.encode(p.stations)],
        ['t', timeRangeParam.encode(p.timeRange)],
        ['x', exclNotesParam.encode(p.excl)],
    ]
    return pairs.filter((kv): kv is [string, string] => kv[1] !== undefined)
}

/** What the plot draws for `p`: recovery's baseline leaves out the excluded notes' station-months, as the page's. */
export function ridesCardModel(p: RidesParams, data: ProcessedData): RidesModel {
    const exclusions = noteExclusions(PLOT_NOTES.filter(n => p.excl.includes(n.code)))
    const baselines = computeBaselines(data.stations, p.baselineYears, exclusions)
    return ridesModel(data, baselines, {
        metric: p.metric,
        groupBy: p.groupBy,
        dayTypes: p.dayTypes,
        stations: p.stations,
        timeRange: p.timeRange,
        view: { mode: p.mode, order: p.order, splitWeekend: p.splitWeekend },
    })
}

/** What the chart's x range depends on. */
type XView = Pick<RidesParams, 'groupBy' | 'timeRange'>

/** The x axis's span (months, `monthIndex`): the page's range, where it sets one; else (recovery; day types' lines
 *  over all time, which Plotly autoranges) the data's. */
export function ridesXRange(m: RidesModel, { groupBy, timeRange }: XView): [number, number] {
    const autorange = groupBy === 'daytype' && m.mode === 'lines' && timeRange === 'all'
    if (!m.range || autorange) return [monthIndex(m.months[0]), monthIndex(m.months[m.months.length - 1])]
    return [dayIndex(m.range[0]), dayIndex(m.range[1])]
}

/** The months the chart shows: its range's first and last months with data. */
export function ridesMonths(m: RidesModel, v: XView): [number, number] {
    const [lo, hi] = ridesXRange(m, v)
    const shown = m.months.map(monthIndex).filter(i => i >= lo && i <= hi)
    return [shown[0], shown[shown.length - 1]]
}

const pctLabel = (v: number) => `${(v * 100).toFixed(1)}%`
const fullCount = (v: number) => Math.round(v).toLocaleString('en-US')

/** Series' values at month `i` (in `m.months`), in the legend's order; `null` where there's none. */
function valuesAt(m: RidesModel, i: number): { s: RidesSeries, v: number | null }[] {
    const mi = monthIndex(m.months[i])
    return m.display.flatMap(name => m.series.filter(s => s.name === name && s.visible)).map(s => {
        const j = s.x.findIndex(x => monthIndex(x) === mi)
        const v = j < 0 ? null : s.y[j]
        return { s, v: v === null || v === undefined || !isFinite(v) ? null : v }
    })
}

/** The latest month, its value per series (or, by station, the total and its busiest and quietest), with the change
 *  from a year before (and, for counts, from 2019); recovery's ratios as percentages of the baseline. Series without a
 *  value that month (a month without holidays) are left out. */
export function ridesSummary(p: Pick<RidesParams, 'metric' | 'groupBy' | 'baselineYears'>, m: RidesModel): string {
    const n = m.months.length
    if (!n) return ''
    const i = n - 1
    const month = monthLabel(monthIndex(m.months[i]))
    const now = valuesAt(m, i).filter(e => e.v)
    if (!now.length) return ''
    const pct = p.metric === 'pct2019'
    if (pct) {
        const vs = `vs. ${baselineLabel(p.baselineYears)}`
        if (now.length > 3) {
            const hi = now.reduce((a, b) => b.v! > a.v! ? b : a)
            const lo = now.reduce((a, b) => b.v! < a.v! ? b : a)
            return `${month}, ${vs}: highest ${hi.s.name} (${pctLabel(hi.v!)}), lowest ${lo.s.name} (${pctLabel(lo.v!)}).`
        }
        return `${month}, ${vs}: ${now.map(e => `${e.s.name} ${pctLabel(e.v!)}`).join(', ')}.`
    }
    const unit = p.metric === 'avg' ? 'avg daily rides' : 'rides'
    const yearAgo = i >= 12 ? valuesAt(m, i - 12) : []
    const change = (v: number, base: number | null | undefined, label: string) => base ? `${signedPct(v / base - 1, 1)} vs ${label}` : null
    if (p.groupBy === 'station') {
        const sum = (es: { v: number | null }[]) => es.reduce((a, e) => a + (e.v ?? 0), 0)
        const total = sum(now)
        const i2019 = m.months.findIndex(d => d.getFullYear() === 2019 && d.getMonth() === m.months[i].getMonth())
        const changes = [
            i >= 12 ? change(total, sum(yearAgo), monthLabel(monthIndex(m.months[i - 12]))) : null,
            i2019 >= 0 && i - 12 !== i2019 ? change(total, sum(valuesAt(m, i2019)), monthLabel(monthIndex(m.months[i2019]))) : null,
        ].filter(Boolean)
        const head = `${month}: ${si(total)} ${unit}${changes.length ? ` (${changes.join('; ')})` : ''}.`
        if (now.length < 2) return head
        const hi = now.reduce((a, b) => b.v! > a.v! ? b : a)
        const lo = now.reduce((a, b) => b.v! < a.v! ? b : a)
        return `${head} Busiest: ${hi.s.name} (${si(hi.v!)}); quietest: ${lo.s.name} (${si(lo.v!)}).`
    }
    const items = now.map(e => {
        const base = yearAgo.find(y => y.s.name === e.s.name)?.v
        return `${e.s.name} ${si(e.v!)}${base ? ` (${signedPct(e.v! / base - 1, 1)} y/y)` : ''}`
    })
    return `${month} ${unit}: ${items.join(', ')}.`
}

export function ridesTitleOf(p: RidesParams): string {
    return p.station
        ? stationRidesTitle(countMetric(p.metric))
        : ridesTitle({ metric: p.metric, groupBy: p.groupBy, baselineYears: p.baselineYears })
}

export function ridesMeta(p: RidesParams, m: RidesModel): CardMeta {
    const title = ridesTitleOf(p)
    const scope = scopeLabel(p)
    const [from, to] = ridesMonths(m, p)
    const months = from === to ? monthLabel(from) : `${monthLabel(from)} – ${monthLabel(to)}`
    // The page's subtitle: a station page's describes the plot (the months would overflow the card's; the description
    // names them); the home page's badges name a day-type subset.
    const subtitle = p.station
        ? [scope, stationRidesSubtitle(m.mode, p.dayTypes)].join(' · ')
        : [scope, months, p.dayTypes.length < DAY_TYPES.length ? dayTypesLabel(p.dayTypes) : ''].filter(Boolean).join(' · ')
    return {
        title,
        subtitle,
        ogTitle: `${title} · ${scope}`,
        description: [ridesSummary(p, m), `${p.station ? `${subtitle} · ${months}` : subtitle}.`].filter(Boolean).join(' '),
    }
}

/** The 12-month average line over a stack (the page's dark-mode color). */
const AVG = 'rgba(255,255,255,0.7)'

/** The chart: the visible series in the page's mode and order, the stack's 12-month average over it, recovery's 100%
 *  line, and (by day type, as lines) each line's last value at its end. */
export function ridesChart(m: RidesModel, { pct, groupBy, timeRange }: XView & { pct: boolean }): string {
    const [lo, hi] = ridesXRange(m, { groupBy, timeRange })
    const visible = m.traces.filter(s => s.visible)
    const traces: TimeTrace[] = visible.map(s => ({ name: s.name, color: s.color, x: s.x.map(monthIndex), y: s.y }))
    const inRange = (x: number) => x >= lo && x <= hi
    let max = 0
    if (m.mode === 'stack') {
        const sums = new Map<number, number>()
        for (const t of traces) t.y.forEach((y, i) => { if (y && inRange(t.x[i])) sums.set(t.x[i], (sums.get(t.x[i]) ?? 0) + y) })
        max = Math.max(0, ...sums.values())
    } else {
        for (const t of traces) t.y.forEach((y, i) => { if (y !== null && inRange(t.x[i])) max = Math.max(max, y) })
    }
    const ys = valueTicks(max, pct)
    const months = m.months.map(monthIndex)
    return timeChart({
        kind: m.mode === 'stack' ? 'stack' : 'lines',
        traces,
        overlays: m.avg ? [{ name: '12mo avg', color: AVG, x: months, y: m.avg, width: 4 }] : [],
        legend: m.display.flatMap(name => visible.filter(s => s.name === name).map(s => ({ label: s.name, color: s.color, line: m.mode === 'lines' }))),
        // The page labels months ("Jan '20") over 2020 on, and years over all time.
        x: { lo, hi, ticks: w => monthTicks(lo, hi, w, 16, pct || timeRange === 'recent' ? 'month' : 'year') },
        y: { ticks: ys, lo: 0, hi: ys[ys.length - 1].v },
        refY: pct ? 1 : undefined,
        endLabels: groupBy === 'daytype' && m.mode === 'lines' ? pct ? pctLabel : fullCount : undefined,
    })
}

/** The whole card, and its meta; the footer names the monthly data's last month. */
export function ridesCard(p: RidesParams, data: ProcessedData): DrawnCard {
    const m = ridesCardModel(p, data)
    const meta = ridesMeta(p, m)
    const months = data.aggregate.months
    const source = sourceLabel(lastYm(months))
    return { svg: card({ title: meta.title, subtitle: meta.subtitle, source }, ridesChart(m, { pct: p.metric === 'pct2019', groupBy: p.groupBy, timeRange: p.timeRange })), meta }
}

/** The last month's "YYYY-MM". */
export function lastYm(months: Date[]): string | undefined {
    const d = months[months.length - 1]
    return d && `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
