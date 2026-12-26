import type { PlotMode } from "pltly/core"
import { modeToggleOptions } from "pltly/react/svg"
import { Toggle } from "./Toggle"

/** A plot's mode picker: an icon per mode the view allows (pltly's options: "Stacked", tip "Stacked bars", …). */
export function ModeToggle({ modes, value, onChange }: {
  modes: readonly PlotMode[]
  value: PlotMode
  onChange: (mode: PlotMode) => void
}) {
  return <Toggle options={modeToggleOptions(modes)} value={value} onChange={onChange} className="mode-toggle" aria-label="Plot mode" />
}
