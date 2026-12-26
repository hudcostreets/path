import { showSetting, Toggle as TkToggle, type ToggleProps } from "tk-toggle"
import { Tooltip } from "./Tooltip"

/** Whether toggles show their icons or their text, site-wide: Shift+I, or the `SpeedDial`'s "Aa" action. Kept in
 *  `localStorage`, and followed by other tabs. */
export const show = showSetting("path:control-style")

/** `tk-toggle`'s row of radios, with path's tips and the site's icons/text setting. */
export function Toggle<V extends string>(props: ToggleProps<V>) {
  return <TkToggle Tip={Tooltip} show={show.useShow()} {...props} />
}

/** All the data, or since COVID. */
export const TIME_RANGES = [
  { value: "all", label: "All Time" },
  { value: "recent", label: "2020–Present" },
] as const

const WEEKEND = [
  { value: "merge", label: "Weekend" },
  { value: "split", label: "Sat · Sun" },
] as const

/** Weekend as one day type, or Saturday and Sunday apart. */
export function WeekendToggle({ split, onChange }: { split: boolean, onChange: (split: boolean) => void }) {
  return <Toggle aria-label="Weekend" options={WEEKEND} value={split ? "split" : "merge"} onChange={v => onChange(v === "split")} />
}
