/** The rides plot's view: `all.pqt`'s rows per station and month, and the series the plot draws from them, by station
 *  or by day type: avg/day, total, or recovery (each month vs. the same calendar month's pre-COVID average). DOM-free:
 *  `RidesPlot` and `StationPage` plot these with Plotly, and the Worker draws the same series as their sections' OG
 *  cards (`worker/og/rides.ts`), so a card can't disagree with its plot. */
import type { PlotMode } from "pltly/core"
import { type Param, codeParam } from "use-prms/core"
import { dayTypeColors } from "./day-type-colors"
import { DAY_TYPE_LABELS, MONTHLY_COLS, colName, dayCols, monthlyPqtCol, type MetricDayTypeCol } from "./dayTypes"
import { ridesModes } from "./rides-modes"
import { rollingAvg } from "./rolling-avg"
import { type SeriesLayout, type SeriesOrder, inOrder, seriesLayout } from "./series-order"
import { STATIONS, STATION_COLORS, displayName } from "./stations"

export type Metric = "avg" | "total" | "pct2019"
export type GroupBy = "daytype" | "station"
export type TimeRange = "all" | "recent"

/** `?m=`: the rides plot's metric. The plots that follow it (the monthly plot, a station page's rides plot) offer avg
 *  and total (`countMetric`). */
export const metricParam = codeParam<Metric>("avg", { avg: "a", total: "t", pct2019: "p" })
export const groupByParam = codeParam<GroupBy>("station", { daytype: "d", station: "s" })
export const timeRangeParam = codeParam<TimeRange>("all", { all: "a", recent: "p" })

/** `?m=`, for a plot offering avg and total only: its percent of 2019 reads as avg. */
export function countMetric(metric: Metric): "avg" | "total" {
  return metric === "pct2019" ? "avg" : metric
}

export const DEFAULT_BASELINE_YEARS = 3

/** `?b=`: the recovery baseline's years, ending 2019: 1–8, default 3 (2017–19). */
export const baselineYearsParam: Param<number> = {
  encode(n: number): string | undefined {
    return n === DEFAULT_BASELINE_YEARS ? undefined : String(n)
  },
  decode(encoded: string | undefined): number {
    if (encoded === undefined) return DEFAULT_BASELINE_YEARS
    const n = parseInt(encoded)
    return isNaN(n) || n < 1 || n > 8 ? DEFAULT_BASELINE_YEARS : n
  },
}

/** A baseline's years: "2019", "2017–19". */
export function baselineLabel(years: number): string {
  return years === 1 ? "2019" : `${2019 - years + 1}–19`
}

export type StationData = { months: Date[] } & Record<MetricDayTypeCol, number[]>

/** Per-station baselines: `baselines[col][calMonth]`, the column's average over the baseline years. */
export type StationBaseline = Record<MetricDayTypeCol, number[]>

export type ProcessedData = {
  stations: Map<string, StationData>
  aggregate: StationData
  firstPostBaselineIdx: number
}

export type RidesRow = { month: string, station: string } & Record<MetricDayTypeCol, number>

/** `all.pqt`'s rows (as hyparquet objects) → `RidesRow`s, by month, then station. */
export function ridesRows(raw: Record<string, unknown>[]): RidesRow[] {
  return raw
    .map(r => ({
      month: r['month'] as string,
      station: r['station'] as string,
      ...Object.fromEntries(MONTHLY_COLS.map(c => [c, (r[monthlyPqtCol(c)] as number) || 0])) as Record<MetricDayTypeCol, number>,
    }))
    .sort((a, b) => a.month.localeCompare(b.month) || a.station.localeCompare(b.station))
}

const emptyCols = (): Record<MetricDayTypeCol, number[]> =>
  Object.fromEntries(MONTHLY_COLS.map(c => [c, []])) as unknown as Record<MetricDayTypeCol, number[]>

/** Per-station series, and the system's (summed across stations per month). */
export function processRides(rows: RidesRow[]): ProcessedData {
  const parseMonth = (m: string): Date => {
    const [yr, mo] = /^(\d{4})-(\d{2})$/.exec(m)!.slice(1, 3).map(i => parseInt(i))
    return new Date(yr, mo - 1, 1)
  }

  const stationMap = new Map<string, { months: string[], cols: Record<MetricDayTypeCol, number[]> }>()
  const monthOrder: string[] = []
  const monthSums = new Map<string, Record<MetricDayTypeCol, number>>()
  for (const row of rows) {
    let entry = stationMap.get(row.station)
    if (!entry) stationMap.set(row.station, entry = { months: [], cols: emptyCols() })
    entry.months.push(row.month)
    let sums = monthSums.get(row.month)
    if (!sums) {
      monthSums.set(row.month, sums = Object.fromEntries(MONTHLY_COLS.map(c => [c, 0])) as Record<MetricDayTypeCol, number>)
      monthOrder.push(row.month)
    }
    for (const c of MONTHLY_COLS) {
      entry.cols[c].push(row[c])
      sums[c] += row[c]
    }
  }

  const aggregate: StationData = { months: monthOrder.map(parseMonth), ...emptyCols() }
  for (const m of monthOrder) {
    const sums = monthSums.get(m)!
    for (const c of MONTHLY_COLS) aggregate[c].push(sums[c])
  }

  const stations = new Map<string, StationData>()
  for (const [name, { months, cols }] of stationMap) {
    stations.set(name, { months: months.map(parseMonth), ...cols })
  }

  // The first month past the baseline years (Jan 2020).
  const firstPostBaselineIdx = aggregate.months.findIndex(m => m.getFullYear() >= 2020)
  return { stations, aggregate, firstPostBaselineIdx }
}

/** The x ranges of all time and of 2020 on, padded half a month past the data's first and last months' bars. */
export function dataRanges(months: Date[]): { allTimeRange: [string, string], recentRange: [string, string] } {
  const last = months[months.length - 1]
  const endDate = new Date(last.getFullYear(), last.getMonth() + 1, 17)
  const end = endDate.toISOString().slice(0, 10)
  return {
    allTimeRange: ['2011-12-17', end],
    recentRange: ['2019-12-17', end],
  }
}

/** `metric` summed over the columns a day-type selection reads (`dayCols`: Saturday and Sunday together as `weekend`). */
export function sumAcrossDayTypes(
  sd: StationData,
  metric: "avg" | "total",
  dayTypes: readonly string[],
  idx: number,
): number {
  let sum = 0
  for (const c of dayCols(dayTypes)) {
    sum += sd[colName(metric, c)][idx]
  }
  return sum
}

/** `?rm`, `?ro`, and `?rw`, as the page holds them. */
export interface RidesView {
  mode?: PlotMode | null
  order?: SeriesOrder | null
  /** By day type: Saturday and Sunday as their own series, not Weekend's. */
  splitWeekend?: boolean
}

export type RidesSeries = { name: string, color: string, x: Date[], y: (number | null)[], visible: boolean }

/** What a rides plot shows. */
export interface RidesModelParams {
  metric: Metric
  groupBy: GroupBy
  /** The picker's day types (`?d=`). */
  dayTypes: string[]
  /** Canonical names; empty: every station. By station, the others' series are hidden (`visible: false`); by day
   *  type, they're left out of the sums. */
  stations: string[]
  /** Recovery always shows 2020 on. */
  timeRange: TimeRange
  view: RidesView
}

/** A rides plot's series, in its mode and legend order (`seriesLayout`: `display`, and `traces` in trace order). */
export interface RidesModel extends SeriesLayout<RidesSeries> {
  /** The series in canonical order: stations', or day types' (`dayCols`). */
  series: RidesSeries[]
  /** The months the x axis covers: all of them, or (recovery) from Jan 2020. */
  months: Date[]
  /** The time range's x range (`dataRanges`); `null` for recovery, which spans its months. */
  range: [string, string] | null
  /** Stacked: the 12-month rolling average of the stack's total, over `months`. */
  avg: (number | null)[] | null
}

/** `series`' mode and order (`seriesLayout`), ranking each series' values within `range` (the shown x range). Lines
 *  rank by their last value, where they end at the right edge. */
function ridesLayout(series: RidesSeries[], { modes, kind, view, range }: {
  modes: PlotMode[]
  kind: "s" | "d"
  view: RidesView
  range: [string, string] | null
}): SeriesLayout<RidesSeries> {
  const [lo, hi] = range ? range.map(d => new Date(d).getTime()) : [-Infinity, Infinity]
  const ranked = series.map(({ name, x, y }) => ({ name, y: y.filter((_, i) => x[i].getTime() >= lo && x[i].getTime() <= hi) }))
  const sl = seriesLayout(ranked, { modes, mode: view.mode, kind, order: view.order, rank: "last" })
  return { ...sl, traces: inOrder(series, sl.traces.map(t => t.name)) }
}

/** The series a rides plot draws, and how. Recovery divides each month by its calendar month's baseline
 *  (`baselines`, `computeBaselines`): per station, their totals; per day type, the selected stations' averages. */
export function ridesModel(
  { stations, aggregate, firstPostBaselineIdx }: ProcessedData,
  baselines: Map<string, StationBaseline>,
  { metric, groupBy, dayTypes, stations: selected, timeRange, view }: RidesModelParams,
  /** Day types' colors' theme (`dayTypeColors`); the cards' is dark. */
  { dark }: { dark: boolean } = { dark: true },
): RidesModel {
  const allMonths = aggregate.months
  const activeStns = selected.length > 0 ? selected : [...STATIONS] as string[]
  const pct = metric === "pct2019"
  const months = pct ? allMonths.slice(firstPostBaselineIdx) : allMonths
  const { allTimeRange, recentRange } = dataRanges(allMonths)
  const range = pct ? null : timeRange === "recent" ? recentRange : allTimeRange
  let series: RidesSeries[]
  /** The stack's total at month `i`. */
  let total: (i: number) => number

  if (groupBy === "station") {
    // Every station draws, so the legend stays a discovery surface; stations outside the filter are hidden (pltly's
    // solo behavior).
    const activeSet = new Set(activeStns)
    series = (STATIONS as readonly string[]).flatMap(station => {
      const sd = stations.get(station)
      const visible = activeSet.has(station)
      const name = displayName(station)
      const color = STATION_COLORS[station]
      if (!sd) return []
      if (pct) {
        const bl = baselines.get(station)
        if (!bl) return []
        const y = months.map((m, i) => {
          const cur = sumAcrossDayTypes(sd, "total", dayTypes, firstPostBaselineIdx + i)
          let base = 0
          for (const c of dayCols(dayTypes)) base += bl[colName("total", c)][m.getMonth()]
          return base > 0 ? cur / base : null
        })
        return [{ name, color, x: months, y, visible }]
      }
      const y = sd.months.map((_, i) => sumAcrossDayTypes(sd, metric, dayTypes, i))
      return [{ name, color, x: sd.months, y, visible }]
    })
    total = i => {
      let sum = 0
      for (const s of activeStns) {
        const sd = stations.get(s)
        if (sd) sum += sumAcrossDayTypes(sd, countMetric(metric), dayTypes, i)
      }
      return sum
    }
  } else {
    const baseMetric = countMetric(metric)
    const colors = dayTypeColors(dark)
    // One series per column: Saturday and Sunday as Weekend, unless split.
    const cols = dayCols(dayTypes, view.splitWeekend)
    const sumForDayType = (dayType: string, idx: number) => {
      let sum = 0
      for (const s of activeStns) {
        const sd = stations.get(s)
        if (sd) sum += sd[colName(baseMetric, dayType)][idx]
      }
      return sum
    }
    const baselineForDayType = (dayType: string, calMonth: number) => {
      let sum = 0
      for (const s of activeStns) {
        const bl = baselines.get(s)
        if (bl) sum += bl[colName(baseMetric, dayType)][calMonth]
      }
      return sum
    }
    series = cols.map(dt => ({
      name: DAY_TYPE_LABELS[dt],
      color: colors[dt],
      x: months,
      y: pct
        ? months.map((m, i) => {
          const base = baselineForDayType(dt, m.getMonth())
          return base > 0 ? sumForDayType(dt, firstPostBaselineIdx + i) / base : 0
        })
        : months.map((_, i) => sumForDayType(dt, i)),
      visible: true,
    }))
    total = i => cols.reduce((sum, dt) => sum + sumForDayType(dt, i), 0)
  }

  const sl = ridesLayout(series, { modes: ridesModes(groupBy, metric), kind: groupBy === "station" ? "s" : "d", view, range })
  const avg = sl.mode === "stack" ? rollingAvg(months.map((_, i) => total(i)), 12) : null
  return { ...sl, series, months, range, avg }
}

export function ridesTitle({ metric, groupBy, baselineYears }: { metric: Metric, groupBy: GroupBy, baselineYears: number }): string {
  const metricLabel = metric === "avg"
    ? "Avg PATH rides per day"
    : metric === "total"
      ? "Monthly PATH ridership"
      : `PATH ridership (% of ${baselineLabel(baselineYears)} avg)`
  return `${metricLabel} ${groupBy === "station" ? "by station" : "by day type"}`
}
