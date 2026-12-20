/** The monthly plot's view: `all.pqt`'s rows, and the per-year series it draws over the months. DOM-free:
 *  `MonthlyPlots` plots these, and the Worker draws the same bars as the section's OG card (`worker/og/monthly.ts`),
 *  so the card can't disagree with the plot. */
import { codeParam } from "use-prms/core"
import { DAY_TYPES, DAY_TYPE_LABELS, MONTHLY_COLS, colName, dayCols, monthlyPqtCol, type MetricDayTypeCol } from "./dayTypes"
import { yearColor } from "./year-color"

export const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

export type MonthlyMetric = "avg" | "total"

/** `?m=`, the rides plot's metric (`RidesPlot`, `StationPage`): this plot follows it where it's avg or total, and
 *  stays at avg for its percent of 2019 (`p`), which decodes here as the default. */
export const monthlyMetricParam = codeParam<MonthlyMetric>("avg", { avg: "a", total: "t" })

export type MonthlyRow = { station: string, year: number, cal_month: number } & Record<MetricDayTypeCol, number>

/** The columns the plot reads from `all.pqt`. */
export const MONTHLY_PQT_COLUMNS = ['month', 'station', ...MONTHLY_COLS.map(monthlyPqtCol)]

/** `all.pqt`'s rows (as hyparquet objects) → `MonthlyRow`s. */
export function monthlyRows(raw: Record<string, unknown>[]): MonthlyRow[] {
  return raw.map(r => {
    const month = r['month'] as string
    return {
      station: r['station'] as string,
      year: parseInt(month.substring(0, 4)),
      cal_month: parseInt(month.substring(5, 7)),
      ...Object.fromEntries(MONTHLY_COLS.map(c => [c, (r[monthlyPqtCol(c)] as number) || 0])) as Record<MetricDayTypeCol, number>,
    }
  })
}

export interface MonthlyView {
  /** Canonical names; empty: every station. */
  stations: string[]
  /** The picker's day types (`?d=`). */
  dayTypes: string[]
  metric: MonthlyMetric
}

export interface MonthlySeries {
  year: number
  /** The year, as the legend names it. */
  name: string
  color: string
  /** Per calendar month, Jan–Dec; 0 where the data has none. */
  y: number[]
}

/** One series per year with data: each month's metric, summed over the stations and the selected day types' columns
 *  (`dayCols`: Saturday and Sunday together as `weekend`). Colored oldest → newest (`yearColor`). */
export function monthlySeries(
  allRows: MonthlyRow[],
  { stations, dayTypes, metric }: MonthlyView,
  { dark }: { dark: boolean } = { dark: true },
): MonthlySeries[] {
  const allStations = [...new Set(allRows.map(r => r.station))]
  const activeStations = stations.length > 0 ? stations : allStations
  const filtered = allRows.filter(r => activeStations.includes(r.station))
  const cols = dayCols(dayTypes)
  const sums = new Map<string, number>()
  for (const r of filtered) {
    const key = `${r.year}-${r.cal_month}`
    let val = 0
    for (const c of cols) val += r[colName(metric, c)]
    sums.set(key, (sums.get(key) ?? 0) + val)
  }
  const years = [...new Set(filtered.map(r => r.year))].sort()
  const minYear = Math.min(...years)
  const maxYear = Math.max(...years)
  return years.flatMap(year => {
    const y = Array.from({ length: 12 }, (_, i) => sums.get(`${year}-${i + 1}`) ?? 0)
    if (y.every(v => v === 0)) return []
    return [{ year, name: String(year), color: yearColor(year, minYear, maxYear, dark), y }]
  })
}

export function monthlyTitle(metric: MonthlyMetric): string {
  return metric === "avg" ? "Avg daily rides by month" : "Rides by month"
}

/** What's summed, and what isn't, when that's one column: "Weekday + Weekend (excl. holiday)"; "" for every day
 *  type. */
export function monthlyDayTypesLabel(dayTypes: readonly string[]): string {
  const excluded = dayCols(DAY_TYPES.filter(d => !dayTypes.includes(d)))
  const included = dayCols(dayTypes).map(c => DAY_TYPE_LABELS[c]).join(" + ")
  return excluded.length === 0
    ? ""
    : excluded.length === 1
      ? `${included} (excl. ${DAY_TYPE_LABELS[excluded[0]].toLowerCase()})`
      : included
}
