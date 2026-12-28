/** The monthly plot's view: `all.pqt`'s rows, and the per-year series it draws over the months. DOM-free:
 *  `MonthlyPlots` plots these, and the Worker draws the same bars as the section's OG card (`worker/og/monthly.ts`),
 *  so the card can't disagree with the plot. */
import { DAY_TYPES, DAY_TYPE_LABELS, MONTHLY_COLS, colName, dayCols, monthlyPqtCol, type MetricDayTypeCol } from "./dayTypes"
import { yearColor } from "./year-color"
import type { PlotMode } from "pltly/core"

/** A plot with a series per year over the 12 months: grouped bars (the default), or a line per year (`?mm`). Years
 *  don't sum, so no stack. */
export const BY_MONTH_MODES: PlotMode[] = ['group', 'lines']

/** Years left out of the by-month plots' monthly means: PATH ridership collapsed in 2020–21, and bridge and tunnel
 *  traffic dipped with it. */
export const MEAN_SKIPPED_YEARS = ['2020', '2021']
export const MEAN_EXCL = 'excl. 2020–21'
/** The monthly mean's name: the lines mode's dotted line, and the cards' legend. */
export const MEAN_LABEL = `avg (${MEAN_EXCL})`

/** Each month's mean over the series (one per year, named for it) but `MEAN_SKIPPED_YEARS`, missing values left out;
 *  `null` for a month none has. pltly's `groupMeans`, which the page draws, over the same traces. */
export function monthMeans(series: readonly { name: string, y: readonly (number | null)[] }[]): (number | null)[] {
  const counted = series.filter(s => !MEAN_SKIPPED_YEARS.includes(s.name))
  return Array.from({ length: 12 }, (_, i) => {
    const ys = counted.map(s => s.y[i]).filter((y): y is number => y !== null && y !== undefined)
    return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : null
  })
}

export const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** The rides plot's `?m=` where it's avg or total; its percent of 2019 leaves this plot at avg (`countMetric`). */
export type MonthlyMetric = "avg" | "total"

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
  /** Per calendar month, Jan–Dec; `null` where the data has none. */
  y: (number | null)[]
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
    // `null` for a month not reported (yet): no bar, and a gap in a line
    const y = Array.from({ length: 12 }, (_, i) => sums.get(`${year}-${i + 1}`) ?? null)
    if (y.every(v => !v)) return []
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
