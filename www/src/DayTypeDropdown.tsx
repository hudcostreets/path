import { dayTypeColors } from "./day-type-colors"
import { DAY_TYPES, DAY_TYPE_LABELS, WEEKEND } from "./dayTypes"
import { useDark } from "./plot-utils"
import { StationDropdown } from "./StationDropdown"

/** The day-type picker (`?d=`): weekday, Saturday, Sunday, holiday, with Weekend as a group checkbox (as the station
 *  picker groups stations into lines). */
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
      regionGroups={[{ label: DAY_TYPE_LABELS.weekend, color: colors.weekend, stations: WEEKEND }]}
      regionGroupsLabel="Groups"
    />
  )
}
