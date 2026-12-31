import { GradientEditor, type Mark, type Ramp } from "tk-gradient"
import { sameRamp } from "tk-gradient/core"
import "tk-gradient/style.css"
import { useRef } from "react"
import { useUndoable } from "undo-redo-versions/react"
import { useSpeedDialAvoid } from "use-kbd"
import { Tooltip } from "./Tooltip"
import { DEFAULT_YEAR_RAMP, YEAR_PRESETS, yearFloor } from "./year-color"

/** A year's label under the bar: the ends, and every 5th year not next to one (so labels don't collide on phones). */
const yearMarks = (years: readonly number[]): Mark[] => {
  const [lo, hi] = [years[0], years[years.length - 1]]
  return years.map(y => ({ value: y, label: y === lo || y === hi || (y % 5 === 0 && y - lo > 1 && hi - y > 1) ? String(y) : '' }))
}

/**
 * `YearRamp`'s panel: tk-gradient's editor, with path's presets (shades, hues) and tk's, reversing, and stops dragged
 * along the bar, each year ticked under it, with a ⚠ where a year's color is too close to the background or the mean
 * lines. Loaded the first time the panel opens, so the first page load doesn't carry it.
 *
 * Edits undo and redo (↶ ↷, ⌘Z / ⇧⌘Z in the editor): a drag, a held arrow key or a color picker is one step. This
 * stays mounted once loaded, open or not, so the history survives closing the panel. `?mv` stays `replaceState`d, so
 * Back still leaves the page rather than undoing.
 */
export default function YearRampEditor({ id, open, ramp, onChange, years, dark }: {
  id: string
  open: boolean
  ramp: Ramp
  onChange: (ramp: Ramp) => void
  /** The plot's, oldest first, spanning the ramp: at least one */
  years: readonly number[]
  dark: boolean
}) {
  // `?mv` decodes to a new ramp each render: compare them by value
  const history = useUndoable(ramp, onChange, { equals: sameRamp })
  // On a phone the panel spans the screen, so the dial would sit on its sliders: it tucks into an edge tab meanwhile
  const panel = useRef<HTMLDivElement>(null)
  useSpeedDialAvoid(panel)
  if (!open) return null
  return (
    <div id={id} ref={panel} className="year-ramp-panel">
      <GradientEditor
        value={ramp}
        onChange={onChange}
        onGesture={history.gesture}
        undo={history}
        presets={YEAR_PRESETS}
        dark={dark}
        domain={[years[0], years[years.length - 1]]}
        step={1}
        reverse
        initial={DEFAULT_YEAR_RAMP}
        marks={yearMarks(years)}
        format={String}
        floor={yearFloor(dark)}
        Tip={Tooltip}
        label="Year colors"
      />
    </div>
  )
}
