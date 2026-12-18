import { ToggleButton, ToggleButtonGroup } from "@mui/material"
import type { PlotMode } from "./series-order"
import { Tooltip } from "./Tooltip"

const SVG = { width: 18, height: 14, viewBox: "0 0 18 14", "aria-hidden": true } as const

export function LinesIcon() {
  return (
    <svg {...SVG}>
      <polyline points="1,11 5,6 9,8 13,3 17,5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
      <polyline points="1,13 5,10 9,11 13,8 17,9" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" opacity={0.5} />
    </svg>
  )
}

/** Three columns, each a solid segment under a faint one. */
export function StackIcon() {
  return (
    <svg {...SVG} fill="currentColor">
      {[[1, 7, 4], [7, 4, 6], [13, 6, 3]].map(([x, low, high]) => (
        <g key={x}>
          <rect x={x} y={14 - low} width={4} height={low} />
          <rect x={x} y={14 - low - high - 1} width={4} height={high} opacity={0.5} />
        </g>
      ))}
    </svg>
  )
}

/** Two pairs of side-by-side bars, solid and faint. */
export function GroupIcon() {
  return (
    <svg {...SVG} fill="currentColor">
      {[[1, 10, 6], [10, 13, 8]].map(([x, a, b]) => (
        <g key={x}>
          <rect x={x} y={14 - a} width={3.2} height={a} />
          <rect x={x + 3.8} y={14 - b} width={3.2} height={b} opacity={0.5} />
        </g>
      ))}
    </svg>
  )
}

const MODES: Record<PlotMode, { label: string, Icon: () => JSX.Element }> = {
  lines: { label: "Lines", Icon: LinesIcon },
  stack: { label: "Stacked bars", Icon: StackIcon },
  group: { label: "Grouped bars", Icon: GroupIcon },
}

/** A plot's mode picker: an icon per mode the view allows (none when it allows one). */
export function ModeToggle({ modes, value, onChange }: {
  modes: readonly PlotMode[]
  value: PlotMode
  onChange: (mode: PlotMode) => void
}) {
  if (modes.length < 2) return null
  return (
    <ToggleButtonGroup size="small" exclusive value={value} onChange={(_, v: PlotMode | null) => v && onChange(v)} className="mode-toggle">
      {modes.map(m => {
        const { label, Icon } = MODES[m]
        return (
          <Tooltip key={m} content={label}>
            <ToggleButton value={m} aria-label={label}><Icon /></ToggleButton>
          </Tooltip>
        )
      })}
    </ToggleButtonGroup>
  )
}
