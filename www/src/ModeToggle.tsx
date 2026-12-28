import { MEAN_MODES, type MeanMode, type PlotMode } from "pltly/core"
import { meanToggleOptions, modeToggleOptions } from "pltly/react/svg"
import { Toggle } from "./Toggle"

/** A plot's mode picker: an icon per mode the view allows (pltly's options: "Stacked", tip "Stacked bars", …). */
export function ModeToggle({ modes, value, onChange }: {
  modes: readonly PlotMode[]
  value: PlotMode
  onChange: (mode: PlotMode) => void
}) {
  return <Toggle options={modeToggleOptions(modes)} value={value} onChange={onChange} className="mode-toggle" aria-label="Plot mode" />
}

/** A by-month plot's means picker (`?ma`): each month's mean over every year, each year's over a trailing window, or
 *  none (pltly's options: "All yrs", "5 yr", …, "Off"). */
export function MeanToggle({ value, onChange }: { value: MeanMode, onChange: (mode: MeanMode) => void }) {
  return <Toggle legend="Avg" options={meanToggleOptions(MEAN_MODES)} value={value} onChange={onChange} className="mean-toggle" />
}
