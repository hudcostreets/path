import { useEffect, useMemo, useState, type ReactNode } from "react"
import { SectionLink } from "use-prms/sections"
import { type AnnotationLayout, type Layout, type Trace, figureOf } from "pltly/svg"

import { FADE_OPACITY, type MeanMode } from 'pltly/core'
import { DARK_THEME, LIGHT_THEME, withMeans } from 'pltly/plotly'
import { SvgBackend, type SvgBackendProps } from 'pltly/react/svg'
import { resolve as dvcResolve } from 'virtual:dvc-data'
import { isDark, useDark } from './ThemeContext'

export { isDark, useDark }

declare global {
  interface Window {
    /** What a chart last drew (`figureOf(container).data` / `.layout`): for e2e tests, as plotly kept `gd._fullData` on
     *  its div. */
    figureOf: typeof figureOf
  }
}
window.figureOf = figureOf

type Margin = NonNullable<Layout['margin']>

const height = 450
const DefaultHeight = height
export const clean = new URLSearchParams(window.location.search).has('clean')

export const hovertemplate = "%{y:,.0f}"
export const hovertemplatePct = "%{y:.1%}"

const resolved = dvcResolve('all.pqt')
export const url = resolved.startsWith('/') ? `${window.location.origin}${resolved}` : resolved

export function ann({ x, ax, ...a }: Partial<Omit<AnnotationLayout, 'x' | 'ax'> & { x: number | Date, ax: number | Date }>): AnnotationLayout {
  if (x instanceof Date) x = x.getTime()
  if (ax instanceof Date) ax = ax.getTime()
  return {
    axref: "x",
    ayref: "y",
    arrowcolor: "#888",
    arrowhead: 0,
    arrowwidth: 1,
    xanchor: "right",
    standoff: 6,
    ...a,
    x, ax,
  }
}

/** A section heading: its id names the section (`?p=<id>`, `sections.ts`), and it links there, so a copied heading
 *  link carries the section and the current view. `.heading`'s `scroll-margin-top` sets where a jump parks it. */
function Heading({ H, id, children }: { H: 'h2' | 'h3', id: string, children: ReactNode }) {
  return <H id={id} className="heading"><SectionLink id={id}>{children}</SectionLink></H>
}
export const H2 = ({ id, children }: { id: string, children: ReactNode }) => <Heading H="h2" id={id}>{children}</Heading>
export const H3 = ({ id, children }: { id: string, children: ReactNode }) => <Heading H="h3" id={id}>{children}</Heading>

/** Blend a hex color toward white (dark mode) or black (light mode) by `t` (0–1).
 *  Reads the live theme from the document; callers re-rendering on theme
 *  change should also be theme-reactive (e.g. via `useDark()`). */
export function blendAvgColor(hexColor: string, t = 0.5): string {
  const base = isDark() ? [255, 255, 255] : [0, 0, 0]
  const hex = hexColor.replace('#', '')
  const r = parseInt(hex.substring(0, 2), 16)
  const g = parseInt(hex.substring(2, 4), 16)
  const b = parseInt(hex.substring(4, 6), 16)
  const mr = Math.round(r + (base[0] - r) * t)
  const mg = Math.round(g + (base[1] - g) * t)
  const mb = Math.round(b + (base[2] - b) * t)
  return `rgb(${mr},${mg},${mb})`
}

export function Loading({ height = DefaultHeight }: { height?: number }) {
  return <div className={"loading"} style={{ height }}>Loading...</div>
}

type PlotOwnProps = {
  id: string
  /** Heading text. Omit (or pass empty) when the plot lives under a shared
   *  section heading rendered by the caller, to avoid a duplicate `<h2>`. */
  title?: string
  /** Heading level for `title`. `2` (default) for section heads; `3` for
   *  a plot that lives under a shared `<h2>` section heading. */
  level?: 2 | 3
  subtitle?: React.ReactNode
  /** Extra left margin (px) on top of the default, for wide y-tick labels
   *  (e.g. "140%"). */
  extraMarginLeft?: number
}

/** A by-month plot's figure (from a bar trace per year), grouped, with its means (`?ma`; pltly's `withMeans`):
 *  `groupmeans` over each month's bars, the month's mean in the hover box's title (all years) or each year's trailing
 *  mean in its row (a window). */
export function byMonthFigure(bars: Trace[], means: MeanMode, dark: boolean): { data: Trace[], layout: Partial<Layout> } {
  const { data, layout } = withMeans(bars, {
    mode: means,
    plot: 'group',
    format: ',.0f',
    theme: dark ? DARK_THEME : LIGHT_THEME,
  })
  // The highlighted year's labels (`activeLabels`) at one size: the smallest any of them needs to fit its month
  return { data: data as Trace[], layout: { barmode: 'group', uniformtext: { mode: 'show', scope: 'trace' }, ...layout } }
}

/** A by-month value's label: "328k", "10.3M". */
const monthLabel = (v: number) => v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : `${Math.round(v / 1000)}k`

/**
 * The highlighted year's values, over its bars in a by-month plot: as wide as a month, not the (narrow) bar, so they read
 * at full size where a month has room and shrink to fit where it doesn't (phones), all to one size (`byMonthFigure`'s
 * `uniformtext`). Over the tallest bars they may run above the plot area; under a month's mean line, pltly lifts them
 * clear of it.
 */
export function activeLabels(trace: Trace, dark: boolean): Partial<Trace> {
  const y: unknown = (trace as { y?: unknown }).y
  const values = Array.isArray(y) ? y as number[] : []
  return {
    text: values.map(v => v > 0 ? `<b>${monthLabel(v)}</b>` : ''),
    textposition: 'outside',
    textangle: 0,
    textfont: { color: dark ? '#e4e4e4' : '#333', size: 14 },
    constraintextto: 'position',
    cliponaxis: false,
  } as Partial<Trace>
}

/** Narrow swatches, set close to their labels. On phones, `Plot` puts the legend at the figure's bottom, centered, in
 *  balanced rows of columns as wide as the widest item, so the swatches line up (pltly's `rows`): at 412 px, 15 years go
 *  5 a row, and 6 crossings 3. */
export const COMPACT_LEGEND = { itemwidth: 12, itemtextgap: 4, rows: 'balanced' } as const

/** Track `window.innerWidth < threshold` as reactive React state. Subscribes
 *  via `matchMedia` — which DevTools responsive-mode toggles fire reliably,
 *  unlike `window.resize` which it skips. */
export function useNarrow(threshold = 600): boolean {
  const query = `(max-width: ${threshold - 1}px)`
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mql = window.matchMedia(query)
    const on = () => setNarrow(mql.matches)
    setNarrow(mql.matches)
    mql.addEventListener('change', on)
    return () => mql.removeEventListener('change', on)
  }, [query])
  return narrow
}

export function Plot(
  { id, title, level = 2, subtitle, extraMarginLeft = 0, ...props }: PlotOwnProps & Partial<Omit<SvgBackendProps, 'style'>>
) {
  const H = level === 3 ? H3 : H2
  const h2 = title ? <H id={id}>{title}</H> : null
  const sub = <div className="plot-subtitle" style={subtitle ? undefined : { visibility: 'hidden' }}>{subtitle || '\u00A0'}</div>
  const narrow = useNarrow()
  const margin = useMemo<Margin>(
    () => ({ l: (narrow ? 30 : 40) + extraMarginLeft, r: narrow ? 20 : 0, t: 0, b: narrow ? 50 : 40 }),
    [narrow, extraMarginLeft],
  )
  const userLayout = props.layout
  // Memoize the computed layout so its identity depends only on `userLayout`: a new layout object on every re-render of
  // this wrapper would re-lay out the plot on every hover.
  const mergedLayout = useMemo<Layout>(() => {
    const { xaxis: xaxisIn, yaxis: yaxisIn, yaxis2: yaxis2In, legend: legendIn, ...rest } = userLayout ?? {}
    const filledRows = narrow && !!legendIn?.rows
    return {
      margin,
      hovermode: "x unified" as const,
      // No drag-zoom or pan, on any axis.
      // A legend in the bottom margin overlaps the x tick labels unless they claim their own margin
      xaxis: { fixedrange: true, ...xaxisIn, ...(filledRows ? { automargin: true } : {}) },
      yaxis: { fixedrange: true, ...yaxisIn },
      ...(yaxis2In ? { yaxis2: { fixedrange: true, ...yaxis2In } } : {}),
      legend: filledRows
        // As wide as the figure (the plot area is narrower by the y-axis labels), at its bottom edge, reserving its
        // height there. Both refs: plotly's container x with paper y reserves more on each redraw.
        ? { ...legendIn, orientation: "h" as const, xref: "container" as const, yref: "container" as const, x: 0.5, xanchor: "center" as const, y: 0, yanchor: "bottom" as const }
        : narrow
          ? { ...legendIn, orientation: "h" as const, x: 0.5, xanchor: "center" as const, y: -0.08, yanchor: "top" as const }
          : { ...legendIn },
      ...rest,
    }
  }, [narrow, userLayout, margin])
  if (!props.data) {
    return <>
      {h2}
      {sub}
      <Loading/>
    </>
  }
  const { data, layout: _layout, soloMode: soloModeIn, ...plotProps } = props
  // Legend-hover solo (pltly built-in). For stacked bars, `fade` leaves the
  // faded segments visibly in the stack — force `hide` so hovering a legend
  // item genuinely solos it. Caller can override.
  const isStack = mergedLayout.barmode === 'stack'
  const soloMode: 'fade' | 'hide' = soloModeIn ?? (isStack ? 'hide' : 'fade')
  return <>
    {h2}
    {sub}
    <SvgBackend
      data={data}
      soloMode={soloMode}
      fadeOpacity={FADE_OPACITY}
      {...plotProps}
      style={{ width: '100%', height: `${height}px` }}
      layout={mergedLayout}
    />
  </>
}
