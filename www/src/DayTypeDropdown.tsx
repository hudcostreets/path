import { dayTypeColors } from "./day-type-colors"
import { DAY_TYPES, DAY_TYPE_LABELS, WEEKEND } from "./dayTypes"
import { useDark } from "./plot-utils"
import { StationDropdown } from "./StationDropdown"

/** The day-type picker (`?d=`): Weekday, Weekend (Saturday and Sunday nested under its checkbox), Holiday. */
export function DayTypeDropdown({ selected, onChange }: { selected: string[], onChange: (dayTypes: string[]) => void }) {
  const colors = dayTypeColors(useDark())
  return (
    <StationDropdown
      label="Day Types"
      stations={[...DAY_TYPES]}
      colors={colors}
      selected={selected}
      nameMap={DAY_TYPE_LABELS}
      onChange={v => onChange(DAY_TYPES.filter(d => v.includes(d)))}
      nestedGroups={[{ label: DAY_TYPE_LABELS.weekend, color: colors.weekend, stations: WEEKEND }]}
    />
  )
}
