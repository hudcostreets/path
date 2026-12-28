/**
 * SVG primitives for the OG cards (as crashes' `worker/og/svg.ts`): text, a card's frame (header, footer) and a
 * value axis. Pure string building; resvg rasterizes (`render.ts`). Inter is the only face (`/_fonts/`); text is
 * measured with its advance widths (`inter-widths.ts`), ignoring kerning.
 */
import { si } from '../../src/si'
import { INTER_WIDTHS } from './inter-widths'

export const W = 1200
export const H = 630
export const PAD = 56

export const BG = '#0d1117'
export const INK = '#e6edf3'
export const MUTED = '#8b949e'
export const GRID = '#262c36'

export function esc(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export type Weight = 400 | 600

/** For a character the table lacks: about a capital's width. */
const WIDE = 0.7

export function textWidth(s: string, size: number, weight: Weight = 400): number {
    const ws = INTER_WIDTHS[weight]
    let em = 0
    for (const ch of s) em += ws[ch] ?? WIDE
    return em * size
}

/** `s`, cut with an ellipsis to fit `px`. */
export function clip(s: string, px: number, size: number, weight: Weight = 400): string {
    if (textWidth(s, size, weight) <= px) return s
    const chars = [...s]
    while (chars.length && textWidth(`${chars.join('').trimEnd()}…`, size, weight) > px) chars.pop()
    return `${chars.join('').trimEnd()}…`
}

export interface TextOpts {
    fill?: string
    weight?: Weight
    anchor?: 'start' | 'middle' | 'end'
    /** An outline in this color under the glyphs, so text stays legible over bars. */
    halo?: string
    /** Degrees, about `(x, y)`; negative turns counterclockwise (an axis's slanted tick labels). */
    rotate?: number
}

export function text(x: number, y: number, s: string, size: number, { fill = INK, weight = 400, anchor = 'start', halo, rotate }: TextOpts = {}): string {
    const stroke = halo ? ` stroke="${halo}" stroke-width="4" stroke-linejoin="round" paint-order="stroke"` : ''
    const transform = rotate ? ` transform="rotate(${rotate} ${r1(x)} ${r1(y)})"` : ''
    return `<text x="${r1(x)}" y="${r1(y)}" font-family="Inter" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${stroke}${transform}>${esc(s)}</text>`
}

export const r1 = (n: number): number => Math.round(n * 10) / 10

export function rect(x: number, y: number, w: number, h: number, fill: string): string {
    return `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" fill="${fill}"/>`
}

/** A line through `pts`, round-jointed; dashed by `dash` (a `stroke-dasharray`), if given. */
export function polyline(pts: [number, number][], stroke: string, width: number, dash?: string): string {
    const dashes = dash ? ` stroke-dasharray="${dash}"` : ''
    return `<polyline points="${pts.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' ')}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"${dashes}/>`
}

export function circle(cx: number, cy: number, r: number, fill: string, stroke?: string): string {
    const outline = stroke ? ` stroke="${stroke}" stroke-width="1"` : ''
    return `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(r)}" fill="${fill}"${outline}/>`
}

export function vline(x: number, y0: number, y1: number, stroke: string): string {
    return `<line x1="${r1(x)}" y1="${r1(y0)}" x2="${r1(x)}" y2="${r1(y1)}" stroke="${stroke}" stroke-width="1"/>`
}

export interface Frame {
    /** The header's site name (default "PATH Ridership"). */
    site?: string
    title: string
    subtitle: string
    /** Right side of the footer, e.g. "PANYNJ data through Nov 2026". */
    source: string
}

/** The box a card's body is drawn in, between `card`'s header and footer. */
export const BODY = { x: PAD, y: 172, w: W - 2 * PAD, h: 390 }

/** Header (site name, title, subtitle) and footer (site, source) around a body drawn in `BODY`. */
export function card(frame: Frame, body: string): string {
    return [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
        rect(0, 0, W, H, BG),
        text(PAD, 62, frame.site ?? 'PATH Ridership', 22, { fill: MUTED, weight: 600 }),
        text(PAD, 112, clip(frame.title, W - 2 * PAD, 42, 600), 42, { weight: 600 }),
        text(PAD, 150, clip(frame.subtitle, W - 2 * PAD, 22), 22, { fill: MUTED }),
        body,
        text(PAD, H - 26, 'pa.hccs.dev', 20, { fill: MUTED, weight: 600 }),
        text(W - PAD, H - 26, frame.source, 20, { fill: MUTED, anchor: 'end' }),
        '</svg>',
    ].join('')
}

/** Round axis ticks from 0 to at least `max`: 1, 2 or 5 × 10^k apart, about `n` of them. */
export function ticks(max: number, n = 5): number[] {
    if (max <= 0) return [0, 1]
    const raw = max / n
    const mag = 10 ** Math.floor(Math.log10(raw))
    const step = [1, 2, 5, 10].map(m => m * mag).find(s => s >= raw) ?? 10 * mag
    const unit = Math.max(1, step)
    const top = Math.ceil(max / unit) * unit
    const out: number[] = []
    for (let v = 0; v <= top + 1e-9; v += unit) out.push(v)
    return out
}

export interface Axis {
    plotX: number
    plotW: number
    /** Bottom of the plot area (y = 0). */
    baseY: number
    /** Value → y pixel. */
    yOf: (v: number) => number
    svg: string
}

/** A labelled axis value. */
export interface Tick {
    v: number
    label: string
}

/** A left value axis with labelled gridlines at `ts`, for a chart in the box `(x, y, w, h)`; `lo` at the bottom, `hi`
 * at the top (`hi < lo` turns it over: a rank's #1 on top). The bottom `xLabelH` px are left for x labels. */
export function valueAxis(ts: Tick[], lo: number, hi: number, x: number, y: number, w: number, h: number, labelSize: number, xLabelH: number): Axis {
    const axisW = Math.max(...ts.map(t => textWidth(t.label, labelSize))) + 12
    const plotX = x + axisW
    const plotW = w - axisW
    const plotH = h - xLabelH
    const yOf = (v: number) => y + plotH - (v - lo) / (hi - lo) * plotH
    const svg = ts.map(t =>
        rect(plotX, yOf(t.v), plotW, 1, GRID)
        + text(plotX - 10, yOf(t.v) + labelSize * 0.35, t.label, labelSize, { fill: MUTED, anchor: 'end' }),
    ).join('')
    return { plotX, plotW, baseY: y + plotH, yOf, svg }
}

/** A value axis from 0 past `max`, SI-labelled: about `n` round ticks (`ticks`). */
export function yAxis(max: number, x: number, y: number, w: number, h: number, labelSize: number, xLabelH: number, n?: number): Axis {
    const ts = ticks(Math.max(max, 1), n)
    return valueAxis(ts.map(v => ({ v, label: si(v) })), 0, ts[ts.length - 1], x, y, w, h, labelSize, xLabelH)
}

export interface LegendItem {
    label: string
    color: string
    /** A line-and-marker series' swatch (a dot on a line), not a bar's square; or a bare line's (a mean's), dashed by
     *  `dash` if given. */
    line?: boolean | { dash?: string }
}

/** Legend swatches in a column, top-left at `(x, y)`, one row per `rowH` px. */
export function legendColumn(items: LegendItem[], x: number, y: number, size: number, rowH: number): string {
    const sw = size * 0.8
    return items.map((it, i) => {
        const baseline = y + i * rowH + size
        const mid = baseline - sw / 2
        const swatch = it.line === true
            ? polyline([[x, mid], [x + sw, mid]], it.color, 2) + circle(x + sw / 2, mid, sw / 3, it.color)
            : it.line
                ? polyline([[x, mid], [x + sw, mid]], it.color, 3, it.line.dash)
                : rect(x, baseline - sw, sw, sw, it.color)
        return swatch + text(x + sw + 8, baseline, it.label, size, { fill: MUTED })
    }).join('')
}

export function legendWidth(labels: string[], size: number): number {
    return size * 0.8 + 8 + Math.max(0, ...labels.map(l => textWidth(l, size)))
}
