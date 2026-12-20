import { INFERNO, getColorAt } from 'pltly/plotly'

/** A year's color on the Inferno ramp, older → newer, for the by-month plots' year bars. Each theme drops the end that
 *  fades into its background: dark mode starts past the deep purples, light mode stops before the yellows, so every
 *  year is ≥ 3:1 against the plot background. DOM-free: the Worker's cards use it too. */
export function yearColor(year: number, minYear: number, maxYear: number, dark: boolean): string {
  const [lo, hi] = dark ? [0.37, 1] : [0, 0.6]
  return getColorAt(INFERNO, lo + (hi - lo) * (year - minYear) / (maxYear - minYear || 1))
}
