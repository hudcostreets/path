import { ToggleButton, ToggleButtonGroup } from "@mui/material"
import { type ReactElement, type ReactNode, useEffect, useRef, useState } from "react"
import { codeParam } from "use-prms"
import { useNarrow } from "./plot-utils"
import { Tooltip } from "./Tooltip"

/** What clicking a legend item does to the other series: hide them (SOLO), or fade them (HIGHLIGHT). */
export type LegendMode = "solo" | "highlight"
export const legendModeParam = codeParam<LegendMode>("solo", { solo: "s", highlight: "h" })

const SVG = { width: 16, height: 12, viewBox: "0 0 16 12", "aria-hidden": true } as const

/** One bar kept; its neighbors hidden (dashed outlines). */
export function SoloIcon() {
  return (
    <svg {...SVG}>
      <rect x={1.5} y={5.5} width={3} height={6} fill="none" stroke="currentColor" strokeWidth={1} strokeDasharray="1.5 1.5" />
      <rect x={6.5} y={1} width={3} height={11} fill="currentColor" />
      <rect x={11.5} y={3.5} width={3} height={8} fill="none" stroke="currentColor" strokeWidth={1} strokeDasharray="1.5 1.5" />
    </svg>
  )
}

/** One bar kept; its neighbors faded. */
export function HighlightIcon() {
  return (
    <svg {...SVG} fill="currentColor">
      <rect x={1} y={5} width={4} height={7} opacity={0.3} />
      <rect x={6} y={1} width={4} height={11} />
      <rect x={11} y={3} width={4} height={9} opacity={0.3} />
    </svg>
  )
}

const MODES: { mode: LegendMode, label: string, tip: string, Icon: () => JSX.Element }[] = [
  { mode: "solo", label: "Solo", tip: "Solo: clicking a legend item hides the others", Icon: SoloIcon },
  { mode: "highlight", label: "Highlight", tip: "Highlight: clicking a legend item fades the others", Icon: HighlightIcon },
]

export function LegendModeToggle({ value, onChange }: { value: LegendMode, onChange: (mode: LegendMode) => void }) {
  return (
    <ToggleButtonGroup size="small" exclusive value={value} onChange={(_, v: LegendMode | null) => v && onChange(v)} className="legend-mode-toggle">
      {MODES.map(({ mode, label, tip, Icon }) => (
        <Tooltip key={mode} content={tip}>
          <ToggleButton value={mode} aria-label={label}><Icon /></ToggleButton>
        </Tooltip>
      ))}
    </ToggleButtonGroup>
  )
}

/** `children` under the plot's legend box, left-aligned with it; hidden while there's no legend. For pltly's
 *  `legendRow`, which renders inside the plot's container, after the plot: a zero-height anchor there, positioned from
 *  the legend's measured box whenever the plot's DOM changes (Plotly re-renders, legends reflow) or the window resizes. */
export function UnderLegend({ children }: { children: ReactNode }) {
  const anchor = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number, top: number } | null>(null)
  useEffect(() => {
    const el = anchor.current
    const container = el?.parentElement
    if (!el || !container) return
    let frame = 0
    const measure = () => {
      frame = 0
      const box = container.querySelector(".legend .bg")
      if (!box) { setPos(null); return }
      const a = el.getBoundingClientRect()
      const r = box.getBoundingClientRect()
      const left = Math.round(r.left - a.left)
      const top = Math.round(r.bottom - a.top + 2)
      setPos(p => p && p.left === left && p.top === top ? p : { left, top })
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
      <div className="under-legend" data-pltly-keep-pin style={pos ? { left: pos.left, top: pos.top } : { visibility: "hidden" }}>
        {children}
      </div>
    </div>
  )
}

/** A plot's legend controls (its mode, SOLO / HIGHLIGHT; falsy entries skipped): under the legend on wide screens
 *  (`legendRow`, for the `Plot`), or in the controls row (`inRow`) on narrow ones, where the legend runs horizontally
 *  below the plot. */
export function useLegendControls(controls: (ReactElement | false | null)[]): { legendRow?: ReactNode, inRow?: ReactNode } {
  const narrow = useNarrow()
  const shown = controls.filter(c => !!c)
  if (!shown.length) return {}
  return narrow ? { inRow: shown } : { legendRow: <UnderLegend>{shown}</UnderLegend> }
}
