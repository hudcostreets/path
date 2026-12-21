import { MultiSelect } from "tk-multi-select"
import { keepPinPanel } from "./keep-pin"
import { dayTypeColors } from "./day-type-colors"
import { DAY_TYPES, DAY_TYPE_LABELS, DEFAULT_DAY_TYPES, WEEKEND, type DayType } from "./dayTypes"
import { useDark } from "./plot-utils"

/** The day-type picker (`?d=`): Weekday, Weekend (Saturday and Sunday nested under its checkbox), Holiday. The last
 *  checked day type can't be unchecked (as in the entries-vs-exits chips): none would leave nothing to plot. */
export function DayTypeDropdown({ selected, onChange }: { selected: string[], onChange: (dayTypes: string[]) => void }) {
  const colors = dayTypeColors(useDark())
  return (
    <MultiSelect<DayType>
      label="Day Types"
      panelProps={keepPinPanel}
      empty="lock"
      defaults={DEFAULT_DAY_TYPES}
      items={DAY_TYPES.map(d => ({ value: d, label: DAY_TYPE_LABELS[d], color: colors[d] }))}
      selected={selected as DayType[]}
      onChange={onChange}
      nestedGroups={[{ label: DAY_TYPE_LABELS.weekend, color: colors.weekend, values: WEEKEND }]}
    />
  )
}
