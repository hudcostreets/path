import { INFERNO, getColorAt } from 'pltly/plotly'

/** The by-month plots' default year colors: shades of the site's periwinkle, darker and lighter. Every shade is ≥ 3:1
 *  against both themes' plot backgrounds and ≥ 2.5:1 against the mean lines drawn over the bars. */
export const YEAR_SHADES = ['#5b63b0', '#8189d6'] as const

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const hex2 = (v: number) => Math.round(v).toString(16).padStart(2, '0')

/**
 * A year's color in the by-month plots, older → newer. By default (`hues` off) a shade of one hue, stepping gently to
 * the newer years, which stand out: lighter in dark mode, darker in light mode. With `hues` (`?mv`), a hue each, along
 * the Inferno ramp, each theme dropping the end that fades into its background: dark mode starts past the deep
 * purples, and light mode keeps to the reds and oranges: past the purples, which its dark mean lines vanish into
 * (≥ 2.6:1 against them), and before the yellows (≥ 3:1 against its white). DOM-free: the Worker's cards use it too.
 */
export function yearColor(year: number, minYear: number, maxYear: number, dark: boolean, hues = false): string {
  const t = (year - minYear) / (maxYear - minYear || 1)
  if (hues) {
    const [lo, hi] = dark ? [0.37, 1] : [0.36, 0.6]
    return getColorAt(INFERNO, lo + (hi - lo) * t)
  }
  const [older, newer] = (dark ? YEAR_SHADES : [...YEAR_SHADES].reverse()).map(rgb)
  return `#${older.map((c, i) => hex2(c + (newer[i] - c) * t)).join('')}`
}
