import { dayTypeColors } from "./day-type-colors"
import { DAY_TYPES, DAY_TYPE_LABELS, WEEKEND, type DayType } from "./dayTypes"
import { MultiSelect } from "./MultiSelect"
import { useDark } from "./plot-utils"

/** The day-type picker (`?d=`): Weekday, Weekend (Saturday and Sunday nested under its checkbox), Holiday. */
export function DayTypeDropdown({ selected, onChange }: { selected: string[], onChange: (dayTypes: string[]) => void }) {
  const colors = dayTypeColors(useDark())
  return (
    <MultiSelect<DayType>
      label="Day Types"
      items={DAY_TYPES.map(d => ({ value: d, label: DAY_TYPE_LABELS[d], color: colors[d] }))}
      selected={selected as DayType[]}
      onChange={v => onChange(DAY_TYPES.filter(d => v.includes(d)))}
      nestedGroups={[{ label: DAY_TYPE_LABELS.weekend, color: colors.weekend, values: WEEKEND }]}
    />
  )
}
