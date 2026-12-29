/**
 * The by-month plots' year colors: a ramp (tk-gradient) over the years shown, oldest → newest. `?mv` names a preset or
 * carries edited stops (at years); the page's editor sets it, and the Worker's cards read it here too (DOM-free).
 */
import { DARK_THEME, LIGHT_THEME } from 'pltly/plotly'
import { PRESETS, type Presets, type Ramp, colorAt, crop, rampCodec, resolve } from 'tk-gradient/core'

/** Shades of the site's periwinkle, darker and lighter: the default ramp. */
export const YEAR_SHADES = ['#5b63b0', '#8189d6'] as const

/** What years' colors should stand out from, in each theme: the plot's background at 3:1, and the mean lines drawn
 *  over the bars (the plot's text color) at 2.5:1. The editor marks a year under either. */
export const yearFloor = (dark: boolean) => {
  const theme = dark ? DARK_THEME : LIGHT_THEME
  return [
    { name: 'the background', color: theme.bg, ratio: 3 },
    { name: 'the mean lines', color: theme.font, ratio: 2.5 },
  ]
}

/**
 * The ramps the editor offers, path's own first:
 * - `shades` (the default): newer years lighter in dark mode, darker in light mode, so they stand out;
 * - `hues`: Inferno's crimsons to oranges, the part over both themes' floors (tk's Inferno clears them from 0.49 to
 *   0.66): its purples sink into dark backgrounds and under light mode's dark mean lines, its yellows under dark
 *   mode's light ones;
 * - then tk's (`viridis`, `inferno`, …), whole, so their ends fall under the floors.
 */
export const YEAR_PRESETS: Presets = {
  shades: {
    dark: { stops: [[0, YEAR_SHADES[0]], [1, YEAR_SHADES[1]]] },
    light: { stops: [[0, YEAR_SHADES[1]], [1, YEAR_SHADES[0]]] },
  },
  hues: crop(PRESETS.inferno, [0.5, 0.65]),
  ...PRESETS,
}

export const DEFAULT_YEAR_RAMP: Ramp = 'shades'

const codec = rampCodec({ init: DEFAULT_YEAR_RAMP, presets: YEAR_PRESETS })

/** `?mv`: absent for the default; a preset's name (`hues`, `viridis_r`); or edited stops (`2012+5b63b0+2026+8189d6`).
 *  A bare `?mv`, from when it was a "Hues" toggle, is `hues`. */
export const yearRampParam = {
  encode: (ramp: Ramp): string | undefined => codec.encode(ramp),
  decode: (s: string | undefined): Ramp => s === '' ? 'hues' : codec.decode(s),
}

/** The years' color function for a ramp, over `[minYear, maxYear]`, in a theme. One year: the ramp's older end. */
export function yearColors(ramp: Ramp, minYear: number, maxYear: number, dark: boolean): (year: number) => string {
  const along = { domain: [minYear, maxYear] as const }
  const g = resolve(ramp, YEAR_PRESETS, { dark, ...along })
  return year => colorAt(g, year, along)
}
