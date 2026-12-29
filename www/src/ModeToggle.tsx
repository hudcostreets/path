import { MEAN_MODES, type MeanMode, type PlotMode } from "pltly/core"
import { meanToggleOptions, modeToggleOptions } from "pltly/react/svg"
import { Toggle } from "./Toggle"
import { Tooltip } from "./Tooltip"

/** A plot's mode picker: an icon per mode the view allows (pltly's options: "Stacked", tip "Stacked bars", …). */
export function ModeToggle({ modes, value, onChange }: {
  modes: readonly PlotMode[]
  value: PlotMode
  onChange: (mode: PlotMode) => void
}) {
  return <Toggle options={modeToggleOptions(modes)} value={value} onChange={onChange} className="mode-toggle" aria-label="Plot mode" />
}

/** A by-month plot's means picker (`?ma`): each month's mean over every year, each year's over a trailing window, or
 *  none (pltly's options, but "All" for its "All yrs": the "Avg" label says what it's of). A labeled native select, so
 *  it takes one button's width (and a phone's own picker); its tip is the selected option's. */
export function MeanSelect({ value, onChange }: { value: MeanMode, onChange: (mode: MeanMode) => void }) {
  const options = meanToggleOptions(MEAN_MODES).map(o => o.value === 'all' ? { ...o, label: 'All' } : o)
  return <Tooltip content={options.find(o => o.value === value)?.tip}>
    <label className="mean-select">
      <span>Avg</span>
      <select value={value} onChange={e => onChange(e.target.value as MeanMode)}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  </Tooltip>
}
