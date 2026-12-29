import { useId, useState } from "react"
import { GradientEditor, type Mark, type Ramp, cssGradient, resolve } from "tk-gradient"
import "tk-gradient/style.css"
import { Tooltip } from "./Tooltip"
import { DEFAULT_YEAR_RAMP, YEAR_PRESETS, yearFloor } from "./year-color"

/** A year's label under the bar: the ends, and every 5th year not next to one (so labels don't collide on phones). */
const yearMarks = (years: readonly number[]): Mark[] => {
  const [lo, hi] = [years[0], years[years.length - 1]]
  return years.map(y => ({ value: y, label: y === lo || y === hi || (y % 5 === 0 && y - lo > 1 && hi - y > 1) ? String(y) : '' }))
}

/**
 * The by-month plots' year colors (`?mv`): a button that is just the ramp's swatch, which opens tk-gradient's editor
 * beside the plot's controls, or under them on phones: path's presets (shades, hues) and tk's, reversing, and stops
 * dragged along the bar, each year ticked under it, with a ⚠ where a year's color is too close to the background or
 * the mean lines. `years`: the plot's, oldest first, spanning the ramp.
 */
export function YearRamp({ ramp, onChange, years, dark }: {
  ramp: Ramp
  onChange: (ramp: Ramp) => void
  years: readonly number[]
  dark: boolean
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  if (!years.length) return null
  const domain = [years[0], years[years.length - 1]] as const
  const swatch = cssGradient(resolve(ramp, YEAR_PRESETS, { dark, domain }), { domain })
  return <>
    <Tooltip content="Year colors: a preset, or your own along a bar" mouseOnly>
      <button
        type="button"
        className="tk-tg-button year-ramp-button"
        aria-label="Year colors"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(o => !o)}
      >
        <span className="year-ramp-swatch" style={{ background: swatch }} />
      </button>
    </Tooltip>
    {open && <div id={id} className="year-ramp-panel">
      <GradientEditor
        value={ramp}
        onChange={onChange}
        presets={YEAR_PRESETS}
        dark={dark}
        domain={domain}
        step={1}
        reverse
        initial={DEFAULT_YEAR_RAMP}
        marks={yearMarks(years)}
        format={String}
        floor={yearFloor(dark)}
        Tip={Tooltip}
        label="Year colors"
      />
    </div>}
  </>
}
