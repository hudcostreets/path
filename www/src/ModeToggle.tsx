import { ToggleButton, ToggleButtonGroup } from "@mui/material"
import { SeriesIcon } from "./SeriesIcon"
import type { PlotMode } from "./series-order"
import { Tooltip } from "./Tooltip"

const LABELS: Record<PlotMode, string> = { lines: "Lines", stack: "Stacked bars", group: "Grouped bars" }

/** A plot's mode picker: an icon per mode the view allows. */
export function ModeToggle({ modes, value, onChange }: {
  modes: readonly PlotMode[]
  value: PlotMode
  onChange: (mode: PlotMode) => void
}) {
  return (
    <ToggleButtonGroup size="small" exclusive value={value} onChange={(_, v: PlotMode | null) => v && onChange(v)} className="mode-toggle">
      {modes.map(m => (
        <Tooltip key={m} content={LABELS[m]}>
          <ToggleButton value={m} aria-label={LABELS[m]}><SeriesIcon mode={m} show="all" /></ToggleButton>
        </Tooltip>
      ))}
    </ToggleButtonGroup>
  )
}
