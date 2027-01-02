/**
 * The entries-vs-exits bars' card (the home page's `?p=b`): the view a page URL shows (`?s`, `?d`, `?ym`), its
 * canonical query, its meta, and its SVG. The totals come from `src/eve-view.ts`, which `EntriesVsExitsBars` plots too.
 */
import { dayTypesParam } from '../../src/dayTypes'
import {
    type EveAgg, type EvePayload, ENTRY_GREEN, EVE_TITLE, EXIT_ORANGE, RATIO_MAX, RATIO_NAME, RATIO_YELLOW,
    eveAgg, eveAxis, eveDaysLabel, eveRatio,
} from '../../src/eve-view'
import type { YmRange } from '../../src/hourly-view'
import { si, signedPct } from '../../src/si'
import { stationsParam } from '../../src/stations'
import { defaultYmRange, ymRangeParam } from '../../src/ymRange'
import { type CardMeta, type DrawnCard, rangeLabel, scopeLabel, sourceLabel } from './common'
import {
    BG, BODY, GRID, type LegendItem, MUTED, card, circle, legendColumn, legendWidth, polyline, rect, text, textWidth,
} from './svg'

/** The bars' URL state on the home page: what its `useUrlState` hooks decode. */
export interface EveParams {
    /** Canonical names (`?s=`); every station when unfiltered. */
    stations: string[]
    /** The picker's day types (`?d=`). */
    dayTypes: string[]
    /** `?ym=`; `null`: the page's default (`defaultYmRange` over the data's months). */
    ym: YmRange | null
}

const get = (sp: URLSearchParams, key: string) => sp.get(key) ?? undefined

export function eveParams(sp: URLSearchParams): EveParams {
    const ym = ymRangeParam.decode(get(sp, 'ym'))
    return {
        stations: stationsParam.decode(get(sp, 's')),
        dayTypes: dayTypesParam.decode(get(sp, 'd')),
        ym: ym && { from: ym[0], to: ym[1] },
    }
}

/** The page query that shows `p` (defaults dropped), without `?p=`. */
export function evePageQuery(p: EveParams): [string, string][] {
    const pairs: [string, string | undefined][] = [
        ['d', dayTypesParam.encode(p.dayTypes)],
        ['s', stationsParam.encode(p.stations)],
        ['ym', p.ym ? ymRangeParam.encode([p.ym.from, p.ym.to]) : undefined],
    ]
    return pairs.filter((kv): kv is [string, string] => kv[1] !== undefined)
}

/** The range the bars total: `?ym=`, else the page's default over the data's months (`PathPlots`: the EvE data
 *  reports its months first, `specs/done/section-dogi.md`). */
export function eveRange(p: EveParams, data: EvePayload): YmRange {
    if (p.ym) return p.ym
    const yms = data.all_yms
    const [from, to] = defaultYmRange([yms[0], yms[yms.length - 1]])
    return { from, to }
}

/** The system's totals and gap, and the range of the stations' gaps. */
export function eveSummary({ stations, sysEntries, sysExits }: EveAgg): string {
    if (!stations.length) return ''
    const sys = `${si(sysEntries)} entries, ${si(sysExits)} exits (gap ${signedPct(eveRatio(sysEntries, sysExits), 1)}).`
    if (stations.length < 2) return sys
    const ratios = stations.map(s => ({ name: s.name, r: eveRatio(s.entries, s.exits) }))
    const lo = ratios.reduce((a, b) => b.r < a.r ? b : a)
    const hi = ratios.reduce((a, b) => b.r > a.r ? b : a)
    return `${sys} Station gaps: ${lo.name} ${signedPct(lo.r)} to ${hi.name} ${signedPct(hi.r)}.`
}

export function eveMeta(p: EveParams, agg: EveAgg, range: YmRange): CardMeta {
    const scope = scopeLabel(p)
    const yms = agg.selectedYms
    // The months the data has in the range, as the hourly card names them.
    const shown = yms.length ? { from: yms[0], to: yms[yms.length - 1] } : range
    const days = Object.values(agg.totalDays).some(n => n > 0) ? eveDaysLabel(agg.totalDays) : ''
    const subtitle = [scope, rangeLabel(shown), days].filter(Boolean).join(' · ')
    return {
        title: EVE_TITLE,
        subtitle,
        ogTitle: `${EVE_TITLE} · ${scope}`,
        description: [eveSummary(agg), `${subtitle}.`].filter(Boolean).join(' '),
    }
}

const LABEL = 16
const LEGEND = 18
const MARK = 15
/** Station names slant as the page's (`tickangle: -30`). */
const SLANT = 30
const SIN = Math.sin(SLANT * Math.PI / 180)
const COS = Math.cos(SLANT * Math.PI / 180)
/** The page's zero line, in dark mode. */
const ZERO = '#888888'
const RATIO_TICKS = [-0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6]

/** The card's chart: per station (busiest first), entries up and exits down from 0, on one axis symmetric about it,
 *  and the gap (`1 − exits/entries`) as a labelled line on a ±60% axis at right; the legend and the system's totals
 *  beside it. */
export function eveChart(agg: EveAgg): string {
    const { stations } = agg
    const legendItems: LegendItem[] = [
        { label: 'Entries', color: ENTRY_GREEN },
        { label: 'Exits', color: EXIT_ORANGE },
        { label: RATIO_NAME, color: RATIO_YELLOW, line: true },
    ]
    const legendW = legendWidth(legendItems.map(it => it.label), LEGEND)
    const chartW = BODY.w - legendW - 28
    const axis = eveAxis(stations)
    const ratioLabels = RATIO_TICKS.map(t => signedPct(t))
    const leftW = Math.max(...axis.ticktext.map(t => textWidth(t, LABEL))) + 12
    const rightW = Math.max(...ratioLabels.map(t => textWidth(t, LABEL))) + 12
    const plotX = BODY.x + leftW
    const plotW = chartW - leftW - rightW
    // A slanted name drops from its tick: its height, and its width's run down the slant.
    const nameW = Math.max(0, ...stations.map(s => textWidth(s.name, LABEL)))
    const xLabelH = LABEL * COS + nameW * SIN + 12
    const plotH = BODY.h - xLabelH
    const zeroY = BODY.y + plotH / 2
    const baseY = BODY.y + plotH
    const yOf = (v: number) => zeroY - v / axis.max * plotH / 2
    const rOf = (r: number) => zeroY - Math.max(-RATIO_MAX, Math.min(RATIO_MAX, r)) / RATIO_MAX * plotH / 2
    const out: string[] = []
    axis.tickvals.forEach((t, i) => {
        out.push(rect(plotX, yOf(t), plotW, 1, GRID))
        out.push(text(plotX - 10, yOf(t) + LABEL * 0.35, axis.ticktext[i], LABEL, { fill: MUTED, anchor: 'end' }))
    })
    RATIO_TICKS.forEach((t, i) => {
        out.push(text(plotX + plotW + 10, rOf(t) + LABEL * 0.35, ratioLabels[i], LABEL, { fill: RATIO_YELLOW }))
    })
    const slot = plotW / Math.max(stations.length, 1)
    const w = slot * 0.8
    const cx = (i: number) => plotX + (i + 0.5) * slot
    stations.forEach((s, i) => {
        out.push(rect(cx(i) - w / 2, yOf(s.entries), w, zeroY - yOf(s.entries), ENTRY_GREEN))
        out.push(rect(cx(i) - w / 2, zeroY, w, yOf(-s.exits) - zeroY, EXIT_ORANGE))
    })
    out.push(rect(plotX, zeroY - 0.5, plotW, 1, ZERO))
    const pts = stations.map((s, i): [number, number] => [cx(i), rOf(eveRatio(s.entries, s.exits))])
    if (pts.length > 1) out.push(polyline(pts, RATIO_YELLOW, 2.5))
    pts.forEach(([x, y]) => out.push(circle(x, y, 5, RATIO_YELLOW, '#000000')))
    // Over the line and the bars.
    stations.forEach((s, i) => {
        out.push(text(pts[i][0], pts[i][1] - 10, signedPct(eveRatio(s.entries, s.exits)), MARK, { fill: RATIO_YELLOW, anchor: 'middle', weight: 600, halo: BG }))
    })
    // Each name ends at its tick, slanting down to the left.
    const nameY = baseY + 8 + LABEL * COS * 0.75
    stations.forEach((s, i) => {
        out.push(text(cx(i) + LABEL * SIN * 0.4, nameY, s.name, LABEL, { fill: MUTED, anchor: 'end', rotate: -SLANT }))
    })
    const legendX = BODY.x + BODY.w - legendW
    const rowH = 30
    out.push(legendColumn(legendItems, legendX, BODY.y, LEGEND, rowH))
    // The page's subtitle's "system:" totals, under the legend.
    const sysY = BODY.y + legendItems.length * rowH + 28 + LEGEND
    const sys: [string, string, 400 | 600][] = [
        ['System', MUTED, 600],
        [`${si(agg.sysEntries)} entries`, MUTED, 400],
        [`${si(agg.sysExits)} exits`, MUTED, 400],
        [`gap ${signedPct(eveRatio(agg.sysEntries, agg.sysExits), 1)}`, RATIO_YELLOW, 600],
    ]
    sys.forEach(([s, fill, weight], i) => out.push(text(legendX, sysY + i * rowH, s, LEGEND, { fill, weight })))
    return out.join('')
}

/** The whole card, and its meta; the footer names the EvE data's last month. */
export function eveCard(p: EveParams, data: EvePayload): DrawnCard {
    const range = eveRange(p, data)
    const agg = eveAgg(data, { stations: p.stations, dayTypes: p.dayTypes, from: range.from, to: range.to })
    const meta = eveMeta(p, agg, range)
    const source = sourceLabel(data.all_yms[data.all_yms.length - 1])
    return { svg: card({ title: meta.title, subtitle: meta.subtitle, source }, eveChart(agg)), meta }
}
