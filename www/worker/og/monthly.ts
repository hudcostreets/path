/**
 * The monthly plot's card (`?p=m`, on the home page or a station page): the view a page URL shows (`?s`, `?d`, `?m`,
 * `?mm`, `?ma`, `?mv`, or a station page), its canonical query, its meta, and its SVG. The series come from
 * `src/monthly-view.ts`, which `MonthlyPlots` draws too.
 */
import {
    MEAN_MODES, type MeanMode, type PlotMode, meanLabel, meanLine, meanParam, meanWindow, modeParam, resolveMeanMode,
    resolveMode, seriesMeans,
} from 'pltly/core'
import { boolParam } from 'use-prms/core'
import { dayTypesParam } from '../../src/dayTypes'
import { lastMonthsRange } from '../../src/hourly-view'
import {
    BY_MONTH_MODES, MONTH_LABELS, type MonthlyMetric, type MonthlyRow, type MonthlySeries,
    monthlyDayTypesLabel, monthlySeries, monthlyTitle,
} from '../../src/monthly-view'
import { countMetric, metricParam } from '../../src/rides-view'
import { si, signedPct } from '../../src/si'
import { type StationInfo, stationsParam } from '../../src/stations'
import { type CardMeta, type DrawnCard, scopeLabel, sourceLabel } from './common'
import { BODY, INK, type LegendItem, MUTED, card, circle, legendColumn, legendWidth, polyline, rect, text, yAxis } from './svg'

/** The monthly plot's URL state on a page: what the page's `useUrlState` hooks decode. */
export interface MonthlyParams {
    /** A station page's station; the home page has none. */
    station?: StationInfo
    /** Canonical names (`?s=`, home only); every station when unfiltered. */
    stations: string[]
    /** The picker's day types (`?d=`). */
    dayTypes: string[]
    /** `?m=`'s avg or total (`countMetric`: its percent of 2019 reads as avg). */
    metric: MonthlyMetric
    /** `?mm`: a line per year, or `null` for the default, grouped bars. */
    mode: PlotMode | null
    /** `?ma`: a trailing window or none, or `null` for the default, each month's mean over every year. */
    means: MeanMode | null
    /** `?mv`: a hue per year, not shades of one. */
    hues: boolean
}

const get = (sp: URLSearchParams, key: string) => sp.get(key) ?? undefined

/** A by-month plot's `?mm` (this one's and `/bt`'s), as the page resolves it; `null` for the default (grouped bars). */
export function byMonthMode(sp: URLSearchParams): PlotMode | null {
    const mode = resolveMode(modeParam.decode(get(sp, 'mm')), BY_MONTH_MODES)
    return mode === BY_MONTH_MODES[0] ? null : mode
}

/** A by-month plot's `?ma`, as the page resolves it; `null` for the default (every year). */
export function byMonthMeans(sp: URLSearchParams): MeanMode | null {
    const means = resolveMeanMode(meanParam.decode(get(sp, 'ma')), MEAN_MODES)
    return means === MEAN_MODES[0] ? null : means
}

/** A page's monthly params from its query (and its station, on a station page). The home page's plot follows the
 *  page's `?s=` (`PathPlots`; hovering another plot's station narrows it only while hovered); a station page's plots
 *  its station. */
export function monthlyParams(sp: URLSearchParams, station?: StationInfo): MonthlyParams {
    return {
        station,
        stations: station ? [station.station] : stationsParam.decode(get(sp, 's')),
        dayTypes: dayTypesParam.decode(get(sp, 'd')),
        metric: countMetric(metricParam.decode(get(sp, 'm'))),
        mode: byMonthMode(sp),
        means: byMonthMeans(sp),
        hues: boolParam.decode(get(sp, 'mv')),
    }
}

/** The page query that shows `p` (defaults dropped), without `?p=` or the station (a path segment). */
export function monthlyPageQuery(p: MonthlyParams): [string, string][] {
    const pairs: [string, string | undefined][] = [
        ['d', dayTypesParam.encode(p.dayTypes)],
        ['m', metricParam.encode(p.metric)],
        ['ma', meanParam.encode(p.means)],
        ['mm', modeParam.encode(p.mode)],
        ['mv', boolParam.encode(p.hues)],
        ['s', p.station ? undefined : stationsParam.encode(p.stations)],
    ]
    return pairs.filter((kv): kv is [string, string] => kv[1] !== undefined)
}

const monthYear = (i: number, year: number) => `${MONTH_LABELS[i]} ${year}`

/** The latest month's value (in `unit`s: "rides", "vehicles"), and its change from a year before and from 2019 (before
 *  the pandemic); then the highest month. */
export function monthlySummary(series: MonthlySeries[], unit: string): string {
    const last = series[series.length - 1]
    if (!last) return ''
    // A year with data has a month of it (`monthlySeries` drops the rest).
    let i = 11
    while (i > 0 && !last.y[i]) i--
    const v = last.y[i] ?? 0
    const vs = (year: number) => {
        const base = series.find(s => s.year === year)?.y[i]
        return base ? `${signedPct(v / base - 1, 1)} vs ${monthYear(i, year)}` : null
    }
    const changes = [vs(last.year - 1), last.year - 1 > 2019 ? vs(2019) : null].filter(Boolean)
    const latest = `${monthYear(i, last.year)}: ${si(v)} ${unit}${changes.length ? ` (${changes.join('; ')})` : ''}.`
    let peak = { year: last.year, i, v }
    for (const s of series) {
        s.y.forEach((y, j) => {
            if (y !== null && y > peak.v) peak = { year: s.year, i: j, v: y }
        })
    }
    return `${latest} Highest: ${monthYear(peak.i, peak.year)} (${si(peak.v)}).`
}

export function monthlyMeta(p: MonthlyParams, series: MonthlySeries[]): CardMeta {
    const title = monthlyTitle(p.metric)
    const scope = scopeLabel(p)
    const subtitle = [scope, monthlyDayTypesLabel(p.dayTypes)].filter(Boolean).join(' · ')
    return {
        title,
        subtitle,
        ogTitle: `${title} · ${scope}`,
        description: [monthlySummary(series, p.metric === 'avg' ? 'avg daily rides' : 'rides'), `${subtitle}.`].filter(Boolean).join(' '),
    }
}

const LABEL = 16
const LEGEND = 18
/** About this many value ticks: the page's density (every 50k, at the default view's ~400k). */
const TICKS = 10

/** The means, as the page draws them: pltly's `groupmeans` default (the font's color, over the background's) over each
 *  month's bars, or a dotted line through the months. */
const MEAN = INK
const MEAN_UNDER = 'rgba(13,17,23,0.8)'
const MEAN_DOTS = '1 6'

/** The runs of 2+ consecutive months with values, as `[month, value]`s: a line's segments (a lone month is only its
 *  marker, as on the page). */
function runs(ys: readonly (number | null)[]): [number, number][][] {
    const out: [number, number][][] = [[]]
    ys.forEach((y, i) => {
        if (y === null) out.push([])
        else out[out.length - 1].push([i, y])
    })
    return out.filter(r => r.length > 1)
}

/** The card's chart: the 12 months, each a group of bars, one per year (oldest first, as the page's), with the means
 *  (`means`, pltly's `withMeans`): every year's, a line across each month's bars at its mean; a window's, each year's
 *  trailing mean over its bar, joined to the next year's; or (`mode` lines) a line per year and a dotted one through
 *  the month's mean (every year), or the latest years' (a window: `meanLine`). The years' legend beside it, oldest on
 *  top, then the means'. */
export function monthlyChart(series: MonthlySeries[], mode: PlotMode | null = null, means: MeanMode | null = null): string {
    const lines = mode === 'lines'
    const meanMode = means ?? MEAN_MODES[0]
    const values = series.map(s => s.y)
    const line = meanLine(values, meanMode)
    // Per year, per month: a window's trailing means, over the bars.
    const trailing = !lines && meanWindow(meanMode) !== undefined ? seriesMeans(values, meanMode) : null
    const legendItems: LegendItem[] = series.map(s => ({ label: s.name, color: s.color, line: lines }))
    if ((trailing?.flat() ?? line).some(m => m !== null)) {
        legendItems.push({ label: meanLabel(meanMode), color: MEAN, line: lines ? { dash: MEAN_DOTS } : {} })
    }
    const legendW = legendWidth(legendItems.map(it => it.label), LEGEND)
    const chartW = BODY.w - legendW - 28
    const max = Math.max(0, ...series.flatMap(s => s.y.filter((y): y is number => y !== null)))
    const xLabelH = LABEL + 14
    const ax = yAxis(max, BODY.x, BODY.y, chartW, BODY.h, LABEL, xLabelH, TICKS)
    const slot = ax.plotW / 12
    const inner = slot * 0.8
    const w = inner / Math.max(series.length, 1)
    const x0 = (i: number) => ax.plotX + i * slot + (slot - inner) / 2
    const cx = (i: number) => ax.plotX + (i + 0.5) * slot
    const at = (run: [number, number][]): [number, number][] => run.map(([i, y]) => [cx(i), ax.yOf(y)])
    const out: string[] = [ax.svg]
    if (lines) {
        for (const s of series) {
            for (const run of runs(s.y)) out.push(polyline(at(run), s.color, 3))
            s.y.forEach((y, i) => { if (y !== null) out.push(circle(cx(i), ax.yOf(y), 3.5, s.color)) })
        }
        for (const run of runs(line)) out.push(polyline(at(run), MEAN, 3, MEAN_DOTS))
    } else {
        for (let i = 0; i < 12; i++) {
            series.forEach((s, j) => {
                const y = s.y[i]
                if (y) out.push(rect(x0(i) + j * w, ax.yOf(y), w, ax.baseY - ax.yOf(y), s.color))
            })
        }
        // A month's segments: across its bars at its mean, or from each year's trailing mean to the next's.
        const segments: [number, number][][] = []
        for (let i = 0; i < 12; i++) {
            if (trailing) {
                const bar = (j: number): [number, number] => [x0(i) + (j + 0.5) * w, ax.yOf(trailing[j][i]!)]
                for (let j = 1; j < series.length; j++) {
                    if (trailing[j - 1][i] !== null && trailing[j][i] !== null) segments.push([bar(j - 1), bar(j)])
                }
            } else {
                const m = line[i]
                if (m !== null) segments.push([[x0(i), ax.yOf(m)], [x0(i) + inner, ax.yOf(m)]])
            }
        }
        // Every underlay, then every line, as pltly's.
        for (const [color, width] of [[MEAN_UNDER, 6], [MEAN, 3]] as const) {
            for (const seg of segments) out.push(polyline(seg, color, width))
        }
    }
    for (let i = 0; i < 12; i++) {
        out.push(text(cx(i), ax.baseY + LABEL + 8, MONTH_LABELS[i], LABEL, { fill: MUTED, anchor: 'middle' }))
    }
    const rowH = Math.min(30, BODY.h / Math.max(legendItems.length, 1))
    out.push(legendColumn(legendItems, BODY.x + BODY.w - legendW, BODY.y, LEGEND, rowH))
    return out.join('')
}

/** The whole card, and its meta; the footer names the monthly data's last month. */
export function monthlyCard(p: MonthlyParams, rows: MonthlyRow[]): DrawnCard {
    const series = monthlySeries(rows, { stations: p.stations, dayTypes: p.dayTypes, metric: p.metric }, { hues: p.hues })
    const meta = monthlyMeta(p, series)
    const source = sourceLabel(lastMonthsRange(rows.map(r => ({ year: r.year, month: r.cal_month })), 1)?.to)
    return { svg: card({ title: meta.title, subtitle: meta.subtitle, source }, monthlyChart(series, p.mode, p.means)), meta }
}
