import { showSetting, Toggle as TkToggle, ToggleButton as TkToggleButton, type ToggleButtonProps, type ToggleProps } from "tk-toggle"
import { Tooltip } from "./Tooltip"

/** Whether toggles show their icons or their text, site-wide: Shift+I, or the `SpeedDial`'s "Aa" action. Kept in
 *  `localStorage`, and followed by other tabs. */
export const show = showSetting("path:control-style")

/** `tk-toggle`'s row of radios, with path's tips and the site's icons/text setting. */
export function Toggle<V extends string>(props: ToggleProps<V>) {
  return <TkToggle Tip={Tooltip} show={show.useShow()} {...props} />
}

/** `tk-toggle`'s on/off button, with path's tips and the site's icons/text setting. */
export function ToggleButton(props: ToggleButtonProps) {
  return <TkToggleButton Tip={Tooltip} show={show.useShow()} {...props} />
}

/** Notes on service disruptions, on the plots: on or off (also the `a` key). */
export function NotesButton({ pressed, onChange }: { pressed: boolean, onChange: (pressed: boolean) => void }) {
  return <ToggleButton label="Notes" tip="Show/hide notes on service disruptions (a)" pressed={pressed} onChange={onChange} />
}

/** The by-month plots' year colors: a hue each (`?mv`), or shades of one (the default). */
export function HuesButton({ pressed, onChange }: { pressed: boolean, onChange: (pressed: boolean) => void }) {
  return <ToggleButton label="Hues" tip="A hue per year (older red → newer yellow), not shades of one" pressed={pressed} onChange={onChange} />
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
