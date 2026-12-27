import { type ReactElement, type ReactNode, useEffect, useRef, useState } from "react"
import type { LegendMode, PlotMode } from "pltly/core"
import { legendModeToggleOptions } from "pltly/react/svg"
import { useNarrow } from "./plot-utils"
import { Toggle } from "./Toggle"

/** SOLO / HIGHLIGHT, each icon drawn in the plot's current mode (`plotMode`): the clicked series alone, or with the
 *  others faded (pltly's options and tips). */
export function LegendModeToggle({ value, onChange, plotMode }: {
  value: LegendMode
  onChange: (mode: LegendMode) => void
  plotMode: PlotMode
}) {
  return <Toggle options={legendModeToggleOptions(plotMode)} value={value} onChange={onChange} className="legend-mode-toggle" aria-label="Legend clicks" />
}

/** Px between the legend's box and the controls under it. */
const GAP = 6

/** `children` under the plot's legend box, as wide as it (wrapping to fit); hidden while there's no legend. For pltly's
 *  `legendRow`, which renders inside the plot's container, after the plot: a zero-height anchor there, positioned from
 *  the legend's measured box (plotly's `.legend .bg`, SVG's `.pltly-legend-bg`) whenever the plot's DOM changes (re-renders,
 *  legends reflow) or the window resizes. */
export function UnderLegend({ children }: { children: ReactNode }) {
  const anchor = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number, top: number, width: number } | null>(null)
  useEffect(() => {
    const el = anchor.current
    const container = el?.parentElement
    if (!el || !container) return
    let frame = 0
    const measure = () => {
      frame = 0
      const box = container.querySelector(".legend .bg, .pltly-legend-bg")
      if (!box) { setPos(null); return }
      const a = el.getBoundingClientRect()
      const r = box.getBoundingClientRect()
      const left = Math.round(r.left - a.left)
      const top = Math.round(r.bottom - a.top + GAP)
      const width = Math.round(r.width)
      setPos(p => p && p.left === left && p.top === top && p.width === width ? p : { left, top, width })
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure) }
    measure()
    const observer = new MutationObserver(schedule)
    observer.observe(container, { childList: true, subtree: true })
    window.addEventListener("resize", schedule)
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", schedule)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [])
  return (
    <div ref={anchor} className="under-legend-anchor">
      <div className="under-legend" data-pltly-keep-pin style={pos ? { left: pos.left, top: pos.top, width: pos.width } : { visibility: "hidden" }}>
        {children}
      </div>
    </div>
  )
}

/** Controls for what clicking the legend does (SOLO / HIGHLIGHT), kept by the legend, apart from the plot's other
 *  controls: under its box on wide screens (`legendRow`, for the `Plot`), or, where the legend runs horizontally along
 *  the figure's bottom (narrow screens), centered under the figure (`belowPlot`, for right after the `Plot`). */
export function useLegendControls(control: ReactElement | false | null): { legendRow?: ReactNode, belowPlot?: ReactNode } {
  const narrow = useNarrow()
  if (!control) return {}
  return narrow
    ? { belowPlot: <div className="below-legend" data-pltly-keep-pin>{control}</div> }
    : { legendRow: <UnderLegend>{control}</UnderLegend> }
}
