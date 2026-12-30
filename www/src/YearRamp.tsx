import { Suspense, lazy, useId, useState } from "react"
import { type Ramp, cssGradient, resolve } from "tk-gradient/core"
import { Tooltip } from "./Tooltip"
import { YEAR_PRESETS } from "./year-color"

const loadEditor = () => import("./YearRampEditor")
const YearRampEditor = lazy(loadEditor)

/**
 * The by-month plots' year colors (`?mv`): a button that is just the ramp's swatch, which opens tk-gradient's editor
 * (`YearRampEditor`) beside the plot's controls, or under them on phones. The editor loads the first time the panel
 * opens (its fetch starts when a pointer or focus reaches the button), and stays mounted after, holding the edits'
 * undo history. `years`: the plot's, oldest first, spanning the ramp.
 */
export function YearRamp({ ramp, onChange, years, dark }: {
  ramp: Ramp
  onChange: (ramp: Ramp) => void
  years: readonly number[]
  dark: boolean
}) {
  const [open, setOpen] = useState(false)
  const [opened, setOpened] = useState(false)
  const id = useId()
  if (!years.length) return null
  const domain = [years[0], years[years.length - 1]] as const
  const swatch = cssGradient(resolve(ramp, YEAR_PRESETS, { dark, domain }), { domain })
  const preload = () => { void loadEditor() }
  return <>
    <Tooltip content="Year colors: a preset, or your own along a bar" mouseOnly>
      <button
        type="button"
        className="tk-tg-button year-ramp-button"
        aria-label="Year colors"
        aria-expanded={open}
        aria-controls={id}
        onPointerEnter={preload}
        onFocus={preload}
        onClick={() => { setOpen(o => !o); setOpened(true) }}
      >
        <span className="year-ramp-swatch" style={{ background: swatch }} />
      </button>
    </Tooltip>
    {opened && <Suspense fallback={null}>
      <YearRampEditor id={id} open={open} ramp={ramp} onChange={onChange} years={years} dark={dark} />
    </Suspense>}
  </>
}
