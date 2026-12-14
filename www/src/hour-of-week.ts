/** Hourly averages, and their layout over a week, for `HourlyPlot`.
 *
 *  PATH's hourly reports give one average for all five weekdays, plus Saturday and Sunday, so the week axis has three
 *  24-hour segments: Sun, Mon–Fri, Sat. Every boundary is a real night: Sun → Mon–Fri is Sunday night, Mon–Fri → Sat
 *  is Friday night, and Sat → (wrapping) Sun is Saturday night. */

export type WeekDayType = "weekday" | "saturday" | "sunday"

export const HOUR_LABELS = [
  "12a", "1a", "2a", "3a", "4a", "5a", "6a", "7a", "8a", "9a", "10a", "11a",
  "12p", "1p", "2p", "3p", "4p", "5p", "6p", "7p", "8p", "9p", "10p", "11p",
]

/** Sunday first, so Sunday night (the quietest stretch of the week) runs straight into the weekday mornings. */
export const WEEK_SEGMENTS: { label: string, dayType: WeekDayType }[] = [
  { label: "Sun", dayType: "sunday" },
  { label: "Mon–Fri", dayType: "weekday" },
  { label: "Sat", dayType: "saturday" },
]

/** Category labels for the week axis's 72 hours: "Sun 12a" … "Mon–Fri 12a" … "Sat 11p". */
export const WEEK_HOURS = WEEK_SEGMENTS.flatMap(({ label }) => HOUR_LABELS.map(h => `${label} ${h}`))

/** Ticks every 6 hours: the segment's name at midnight, the hour otherwise. */
export const WEEK_TICKS = {
  tickvals: WEEK_HOURS.filter((_, i) => i % 6 === 0),
  ticktext: WEEK_HOURS.flatMap((_, i) => i % 6 !== 0 ? [] : [i % 24 === 0 ? WEEK_SEGMENTS[i / 24].label : HOUR_LABELS[i % 24]]),
}

/** Category-axis positions between segments, for divider lines. */
export const WEEK_DIVIDERS = WEEK_SEGMENTS.slice(1).map((_, d) => (d + 1) * 24 - 0.5)

/** Per-hour (0–23) mean of every `values` getter over `rows`, times `scale`, rounded. An hour with no rows is 0.
 *  `scale` turns a per-station mean into a sum over that many stations. */
export function hourlyMeans<R extends { hour: number }>(rows: R[], values: ((r: R) => number)[], scale = 1): number[] {
  const sums = Array<number>(24).fill(0)
  const counts = Array<number>(24).fill(0)
  for (const r of rows) {
    for (const value of values) {
      sums[r.hour] += value(r)
      counts[r.hour] += 1
    }
  }
  return sums.map((sum, h) => counts[h] ? Math.round(sum * scale / counts[h]) : 0)
}

/** Lay per-day-type hourly series out over the week axis (`WEEK_HOURS` order). A day type with no series leaves its
 *  hours empty (`null`). */
export function weekValues(byDayType: Partial<Record<WeekDayType, number[]>>): (number | null)[] {
  return WEEK_SEGMENTS.flatMap(({ dayType }) => byDayType[dayType] ?? Array<null>(24).fill(null))
}
