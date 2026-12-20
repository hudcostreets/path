/**
 * Time-series charts for the cards: months along x, as stacked bars, lines or steps, with a value axis at left and
 * the legend at right. The rides, recovery and rank cards (`rides.ts`, `station.ts`) and the B&T traffic card
 * (`bt.ts`) draw with it.
 */
import { si } from '../../src/si'
import {
    BG, BODY, MUTED, type LegendItem, type Tick, circle, legendColumn, legendWidth, polyline, rect, text, textWidth, ticks,
    valueAxis,
} from './svg'

/** `d`'s month as a number: `year * 12 + month` (0-based), the cards' x unit. */
export function monthIndex(d: Date): number {
    return d.getFullYear() * 12 + d.getMonth()
}

/** "2011-12-17" → its fractional month (`monthIndex`, plus the days into it): a page's padded x range. */
export function dayIndex(ymd: string): number {
    const [y, m, d] = ymd.split('-').map(Number)
    return y * 12 + m - 1 + (d - 1) / 30
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Nov 2026", for a month index. */
export function monthLabel(i: number): string {
    return `${MONTHS[((i % 12) + 12) % 12]} ${Math.floor(i / 12)}`
}

/** A month axis's labels, in the page's format: months ("Jan '20", its `%b '%y`) or years ("'12", `'%y`); every 3, 6,
 *  12 or more months, as many as fit in `plotW` px. */
export function monthTicks(lo: number, hi: number, plotW: number, size: number, fmt: 'month' | 'year'): Tick[] {
    const label = (i: number) => {
        const yy = String(Math.floor(i / 12) % 100).padStart(2, '0')
        return fmt === 'month' ? `${MONTHS[i % 12]} '${yy}` : `'${yy}`
    }
    const span = Math.max(hi - lo, 1)
    const step = [3, 6, 12, 24, 36, 60].find(s => plotW * s / span >= textWidth(label(0), size) + 18) ?? 120
    const out: Tick[] = []
    for (let i = Math.ceil(lo / step) * step; i <= hi; i += step) out.push({ v: i, label: label(i) })
    return out
}

/** Year ticks ("2011"): every 1, 2 or 5 years, as many as fit in `plotW` px. */
export function yearTicks(lo: number, hi: number, plotW: number, size: number): Tick[] {
    const span = Math.max(hi - lo, 1)
    const step = [1, 2, 5].find(s => plotW * s / span >= textWidth('2000', size) + 14) ?? 10
    const out: Tick[] = []
    for (let y = Math.ceil(lo / step) * step; y <= hi; y += step) out.push({ v: y, label: String(y) })
    return out
}

/** Value ticks from 0 past `max`: SI counts (about 6), or (`pct`) percentages of ratios (about 8: every 20% up to
 *  ~150%, as the page's). */
export function valueTicks(max: number, pct: boolean): Tick[] {
    if (!pct) return ticks(Math.max(max, 1), 6).map(v => ({ v, label: si(v) }))
    return ticks(Math.max(max * 100, 1), 8).map(v => ({ v: v / 100, label: `${v}%` }))
}

export interface TimeTrace {
    name: string
    color: string
    /** Months (`monthIndex`), or whatever unit the chart's x ticks label. */
    x: number[]
    y: (number | null)[]
    /** Lines: stroke width (default 3). */
    width?: number
    dash?: boolean
    /** Lines: a dot at each point. */
    markers?: boolean
}

export interface TimeChart {
    kind: 'stack' | 'lines' | 'steps'
    /** In draw order: a stack's bottom first; a line under the ones after it. */
    traces: TimeTrace[]
    /** Lines over the bars (a stack's 12-month average). */
    overlays?: TimeTrace[]
    /** Top to bottom. */
    legend: LegendItem[]
    /** The x axis's span, and its labels for a plot `plotW` px wide (`monthTicks`). */
    x: { lo: number, hi: number, ticks: (plotW: number) => Tick[] }
    /** The value axis: its labelled ticks, and its bottom and top values (`hi < lo`: turned over, a rank's #1 on top). */
    y: { ticks: Tick[], lo: number, hi: number }
    /** A reference line across the plot (100% of a baseline). */
    refY?: number
    /** Labels each line's last value at the plot's right edge, where there are two lines or more (as the page's end
     *  annotations). */
    endLabels?: (v: number) => string
    /** A bar's width, in x units (default 0.8: a month's, less Plotly's gap). */
    barWidth?: number
}

const LABEL = 16
const LEGEND = 18
const END = 15
const REF = '#777777'

/** Labels' baselines near `ys`, at least `gap` apart, kept between `top` and `bottom`, in the given order. */
export function spread(ys: number[], gap: number, top: number, bottom: number): number[] {
    const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y)
    const out = order.map(o => o.y)
    for (let k = 1; k < out.length; k++) out[k] = Math.max(out[k], out[k - 1] + gap)
    const over = out.length ? out[out.length - 1] - bottom : 0
    if (over > 0) for (let k = 0; k < out.length; k++) out[k] -= over
    for (let k = 0; k < out.length; k++) out[k] = Math.max(out[k], top + k * gap)
    const res = new Array<number>(ys.length)
    order.forEach((o, k) => { res[o.i] = out[k] })
    return res
}

/** The points of `t` as runs between its gaps (nulls), in px. */
function runs(t: TimeTrace, px: (x: number) => number, py: (y: number) => number, steps: boolean): [number, number][][] {
    const out: [number, number][][] = []
    let run: [number, number][] = []
    t.y.forEach((y, i) => {
        if (y === null || y === undefined || !isFinite(y)) {
            if (run.length) out.push(run)
            run = []
            return
        }
        const p: [number, number] = [px(t.x[i]), py(y)]
        // A step holds its value until the next point (Plotly's `shape: "hv"`).
        if (steps && run.length) run.push([p[0], run[run.length - 1][1]])
        run.push(p)
    })
    if (run.length) out.push(run)
    return out
}

export function timeChart(c: TimeChart): string {
    const legendW = c.legend.length ? legendWidth(c.legend.map(it => it.label), LEGEND) + 28 : 0
    const lines = c.kind !== 'stack' ? c.traces : []
    const ends = c.endLabels && lines.length >= 2
        ? lines.flatMap(t => {
            for (let i = t.y.length - 1; i >= 0; i--) {
                const y = t.y[i]
                if (y !== null && y !== undefined && isFinite(y)) return [{ t, x: t.x[i], y, label: c.endLabels!(y) }]
            }
            return []
        })
        : []
    const endW = ends.length ? Math.max(...ends.map(e => textWidth(e.label, END, 600))) + 14 : 0
    const xLabelH = LABEL + 14
    const ax = valueAxis(c.y.ticks, c.y.lo, c.y.hi, BODY.x, BODY.y, BODY.w - legendW - endW, BODY.h, LABEL, xLabelH)
    const { lo, hi } = c.x
    const px = (x: number) => ax.plotX + (x - lo) / (hi - lo) * ax.plotW
    const slot = ax.plotW / (hi - lo)
    const out: string[] = [ax.svg]
    if (c.refY !== undefined) out.push(rect(ax.plotX, ax.yOf(c.refY), ax.plotW, 1, REF))
    // Bars and lines are clipped to the plot's x span, as Plotly's are: a page's range can start after a series does,
    // or on a bar's middle.
    const clipped: string[] = []
    if (c.kind === 'stack') {
        const w = slot * (c.barWidth ?? 0.8)
        const base = new Map<number, number>()
        for (const t of c.traces) {
            t.y.forEach((y, i) => {
                const x = t.x[i]
                if (!y || x < lo - 1 || x > hi + 1) return
                const b = base.get(x) ?? 0
                clipped.push(rect(px(x) - w / 2, ax.yOf(b + y), w, ax.yOf(b) - ax.yOf(b + y), t.color))
                base.set(x, b + y)
            })
        }
    }
    const drawLine = (t: TimeTrace, steps: boolean) => {
        for (const run of runs(t, px, ax.yOf, steps)) {
            if (run.length > 1) {
                const line = polyline(run, t.color, t.width ?? 3)
                clipped.push(t.dash ? line.replace('/>', ' stroke-dasharray="8 6"/>') : line)
            }
            if (t.markers) for (const [x, y] of run) clipped.push(circle(x, y, 3.5, t.color))
        }
    }
    for (const t of lines) drawLine(t, c.kind === 'steps')
    for (const t of c.overlays ?? []) drawLine(t, false)
    if (clipped.length) {
        const top = BODY.y - 8
        out.push(
            `<defs><clipPath id="plot"><rect x="${ax.plotX}" y="${top}" width="${ax.plotW}" height="${ax.baseY + 8 - top}"/></clipPath></defs>`,
            `<g clip-path="url(#plot)">${clipped.join('')}</g>`,
        )
    }
    if (ends.length) {
        const ys = spread(ends.map(e => ax.yOf(e.y) + END * 0.35), END + 3, BODY.y + END, ax.baseY)
        ends.forEach((e, k) => out.push(text(ax.plotX + ax.plotW + 8, ys[k], e.label, END, { fill: e.t.color, weight: 600, halo: BG })))
    }
    for (const t of c.x.ticks(ax.plotW)) {
        out.push(text(px(t.v), ax.baseY + LABEL + 8, t.label, LABEL, { fill: MUTED, anchor: 'middle' }))
    }
    if (c.legend.length) {
        const rowH = Math.min(30, BODY.h / c.legend.length)
        out.push(legendColumn(c.legend, BODY.x + BODY.w - legendW + 28, BODY.y, LEGEND, rowH))
    }
    return out.join('')
}
