import { useEffect, useMemo, useState, type ReactNode } from "react"
import { SectionLink } from "use-prms/sections"
import { Annotations, Data, Layout, Margin } from "plotly.js"

import { INFERNO, getColorAt } from 'pltly'
import { Plot as PltlyPlot, type PlotProps as PltlyPlotProps } from 'pltly/react'
import { resolve as dvcResolve } from 'virtual:dvc-data'
import { isDark, useDark } from './ThemeContext'

export { isDark, useDark }

const height = 450
const DefaultHeight = height
export const clean = new URLSearchParams(window.location.search).has('clean')

/** A year's color on the Inferno ramp, older → newer, for the by-month plots' year bars. Each theme drops the end that
 *  fades into its background: dark mode starts past the deep purples, light mode stops before the yellows, so every
 *  year is ≥ 3:1 against the plot background. */
export function yearColor(year: number, minYear: number, maxYear: number, dark: boolean): string {
  const [lo, hi] = dark ? [0.37, 1] : [0, 0.6]
  return getColorAt(INFERNO, lo + (hi - lo) * (year - minYear) / (maxYear - minYear || 1))
}

export const hovertemplate = "%{y:,.0f}"
export const hovertemplatePct = "%{y:.1%}"

const resolved = dvcResolve('all.pqt')
export const url = resolved.startsWith('/') ? `${window.location.origin}${resolved}` : resolved

export function ann({ x, ax, ...a }: Partial<Omit<Annotations, 'x' | 'ax'> & { x: number | Date, ax: number | Date }>): Partial<Annotations> {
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

export function rollingAvg(values: number[], window: number): (number | null)[] {
  return values.map((_, i) => {
    if (i < window - 1) return null
    let sum = 0
    for (let j = i - window + 1; j <= i; j++) sum += values[j]
    return sum / window
  })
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

/** Highlighted plots' other traces' opacity (pltly's `fadeOpacity`): faint enough that the highlighted one stands
 *  out, but still readable as series. */
export const FADE_OPACITY = 0.4

export function Plot(
  { id, title, level = 2, subtitle, extraMarginLeft = 0, ...props }: PlotOwnProps & Partial<Omit<PltlyPlotProps, 'style'>> & { layout?: Partial<Layout> }
) {
  const H = level === 3 ? H3 : H2
  const h2 = title ? <H id={id}>{title}</H> : null
  const sub = <div className="plot-subtitle" style={subtitle ? undefined : { visibility: 'hidden' }}>{subtitle || '\u00A0'}</div>
  const narrow = useNarrow()
  const margin = useMemo<Partial<Margin>>(
    () => ({ l: (narrow ? 30 : 40) + extraMarginLeft, r: narrow ? 20 : 0, t: 0, b: narrow ? 50 : 40 }),
    [narrow, extraMarginLeft],
  )
  const userLayout = (props as { layout?: Partial<Layout> }).layout
  const dark = useDark()
  // Memoize the computed layout so its identity depends only on `userLayout`.
  // Otherwise every re-render of this wrapper would create a new layout object,
  // causing pltly's Plot to fire a redundant Plotly.react on every hover.
  const mergedLayout = useMemo(() => {
    const { xaxis: xaxisIn, yaxis: yaxisIn, legend: legendIn, ...rest } = userLayout ?? {}
    return {
      autosize: true,
      margin,
      hovermode: "x unified" as const,
      hoverlabel: dark ? { bgcolor: "#2a2a3e", bordercolor: "#8a8ab8", font: { color: "#e4e4e4" } } : undefined,
      xaxis: { fixedrange: true, ...xaxisIn },
      yaxis: { fixedrange: true, ...yaxisIn },
      legend: narrow
        ? { ...legendIn, orientation: "h" as const, x: 0.5, xanchor: "center" as const, y: -0.08, yanchor: "top" as const }
        : { ...legendIn },
      ...rest,
    }
  }, [narrow, userLayout, margin, dark])
  if (!props.data) {
    return <>
      {h2}
      {sub}
      <Loading/>
    </>
  }
  const { data, layout: _layout, soloMode: soloModeIn, ...plotProps } = props as { data: Data[], layout?: Partial<Layout>, soloMode?: 'fade' | 'hide' } & Omit<PltlyPlotProps, 'style' | 'data' | 'layout' | 'soloMode'>
  // Legend-hover solo (pltly built-in). For stacked bars, `fade` leaves the
  // faded segments visibly in the stack — force `hide` so hovering a legend
  // item genuinely solos it. Caller can override.
  const isStack = mergedLayout.barmode === 'stack'
  const soloMode: 'fade' | 'hide' = soloModeIn ?? (isStack ? 'hide' : 'fade')
  return <>
    {h2}
    {sub}
    <PltlyPlot
      data={data}
      soloMode={soloMode}
      fadeOpacity={FADE_OPACITY}
      {...plotProps}
      style={{ width: '100%', height: `${height}px` }}
      layout={mergedLayout}
    />
  </>
}
