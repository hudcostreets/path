import { INFERNO, getColorAt } from 'pltly/plotly'

/** A year's color on the Inferno ramp, older → newer, for the by-month plots' year bars. Each theme drops the end that
 *  fades into its background: dark mode starts past the deep purples, and light mode keeps to the middle, the reds and
 *  oranges: past the purples, which its dark mean lines vanish into (≥ 2.6:1 against them), and before the yellows
 *  (≥ 3:1 against its white). DOM-free: the Worker's cards use it too. */
export function yearColor(year: number, minYear: number, maxYear: number, dark: boolean): string {
  const [lo, hi] = dark ? [0.37, 1] : [0.36, 0.6]
  return getColorAt(INFERNO, lo + (hi - lo) * (year - minYear) / (maxYear - minYear || 1))
}
