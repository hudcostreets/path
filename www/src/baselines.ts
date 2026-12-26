/** Pre-COVID "Recovery" baselines (per station × day type × calendar month),
 *  minus station-months affected by known service disruptions. */
import { DAY_COL_DAYS, MONTHLY_COLS, type DayCol } from "./dayTypes"
import type { DisruptionNote } from "./plot-notes"
import type { StationBaseline, StationData } from "./rides-view"

const { floor } = Math

/** Station × month (`YYYY-MM`) × day type, excluded from a baseline */
export type Exclusion = { station: string, month: string, dayType: string }

/** Every station × month × day-type cell covered by `notes`. */
export function noteExclusions(notes: DisruptionNote[]): Exclusion[] {
  const exclusions: Exclusion[] = []
  for (const n of notes) {
    const [y0, m0] = n.x0.split('-').map(s => parseInt(s))
    const [y1, m1] = n.x1.split('-').map(s => parseInt(s))
    for (let ym = y0 * 12 + m0 - 1; ym <= y1 * 12 + m1 - 1; ym++) {
      const month = `${floor(ym / 12)}-${String(ym % 12 + 1).padStart(2, '0')}`
      for (const station of n.stations) {
        for (const dayType of n.dayTypes) {
          exclusions.push({ station, month, dayType })
        }
      }
    }
  }
  return exclusions
}

/** Per-station, per-calendar-month means over `nYears` pre-COVID years (ending
 *  2019), skipping `exclusions`. A calendar month whose baseline-year values
 *  are all excluded falls back to the latest non-excluded value before the
 *  window (e.g. WTC weekends with a 2019-only baseline use 2017's). */
export function computeBaselines(
  stations: Map<string, StationData>,
  nYears: number,
  exclusions: Exclusion[],
): Map<string, StationBaseline> {
  const startYear = 2019 - nYears + 1
  const excludeSet = new Set(exclusions.map(e => `${e.station}|${e.month}|${e.dayType}`))
  const baselines = new Map<string, StationBaseline>()
  for (const [name, sd] of stations) {
    const bl = {} as StationBaseline
    for (const col of MONTHLY_COLS) {
      // A column is excluded where any of its days is (`weekend` where Saturday's or Sunday's is).
      const days = DAY_COL_DAYS[col.slice(col.indexOf('_') + 1) as DayCol]
      const sums = new Array(12).fill(0)
      const counts = new Array(12).fill(0)
      const fallbacks: ({ yr: number, v: number } | undefined)[] = new Array(12).fill(undefined)
      for (let i = 0; i < sd.months.length; i++) {
        const m = sd.months[i]
        const yr = m.getFullYear()
        if (yr > 2019) continue
        const mo = m.getMonth()
        const mm = String(mo + 1).padStart(2, '0')
        if (days.some(d => excludeSet.has(`${name}|${yr}-${mm}|${d}`))) continue
        const v = sd[col][i]
        if (yr < startYear) {
          const fb = fallbacks[mo]
          if (!fb || yr > fb.yr) fallbacks[mo] = { yr, v }
          continue
        }
        sums[mo] += v
        counts[mo]++
      }
      bl[col] = sums.map((sum, mo) => counts[mo] > 0 ? sum / counts[mo] : fallbacks[mo]?.v ?? 0)
    }
    baselines.set(name, bl)
  }
  return baselines
}
