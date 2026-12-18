/** The hourly plot's view: its URL params, its rows, and the series it draws. DOM-free: `HourlyPlot` renders these
 *  with Plotly, and the Worker draws the same series as the section's OG card (`worker/og/hourly-card.ts`), so the
 *  card can't disagree with the plot. */
import { boolParam, codeParam } from "use-prms/core"
import { dayTypeColors } from "./day-type-colors"
import { type PlotMode, type SeriesOrder, defaultOrder, displayOrder, fullOrder, inOrder, orderParam, reorder, resolveMode, traceOrder } from "./series-order"
import { WEEK_HOURS, WEEK_SEGMENTS, hourlyMeans, weekValues } from "./hour-of-week"

export const STATIONS = [
  "Christopher St.", "9th Street", "14th Street", "23rd Street", "33rd Street",
  "WTC", "Newark", "Harrison", "Journal Square", "Grove Street",
  "Exchange Place", "Newport", "Hoboken",
] as const

export const STATION_COLORS: Record<string, string> = {
  "Christopher St.": "#636efa",
  "9th Street": "#EF553B",
  "14th Street": "#00cc96",
  "23rd Street": "#ab63fa",
  "33rd Street": "#FFA15A",
  "WTC": "#19d3f3",
  "Newark": "#FF6692",
  "Harrison": "#B6E880",
  "Journal Square": "#FF97FF",
  "Grove Street": "#FECB52",
  "Exchange Place": "#636efa",
  "Newport": "#EF553B",
  "Hoboken": "#00cc96",
}

export type DayType = "weekday" | "saturday" | "sunday" | "holiday"
export type GroupBy = "station" | "daytype" | "direction"
export type Direction = "entry" | "exit"
/** X axis: the 24 hours of an average day, or a week's three day types in sequence (Sun, Mon–Fri, Sat). */
export type XAxis = "day" | "week"

// The picker is 3-value (Weekday/Weekend/Holiday), shared via `?d=` with RidesPlot + EntriesVsExitsBars; "weekend"
// expands to saturday + sunday for aggregation.
export const PICKER_TO_RAW: Record<string, DayType[]> = {
  weekday: ["weekday"],
  weekend: ["saturday", "sunday"],
  holiday: ["holiday"],
}

export const groupByParam = codeParam<GroupBy>("station", { station: "s", daytype: "d", direction: "r" })
// Single-station mode (per-station pages) has no BY STATION view.
export const stationGroupByParam = codeParam<GroupBy>("daytype", { station: "s", daytype: "d", direction: "r" })
export const directionParam = codeParam<Direction>("entry", { entry: "n", exit: "x" })
export const xAxisParam = codeParam<XAxis>("day", { day: "d", week: "w" })
/** `?hw`: draw Saturday and Sunday apart, where `weekendSplittable`. */
export const splitWeekendParam = boolParam

export const DIRECTION_COLORS: Record<Direction, string> = {
  entry: "#22c55e",
  exit: "#f97316",
}
export const DIRECTION_LABELS: Record<Direction, string> = {
  entry: "Entries",
  exit: "Exits",
}

export const DAY_TYPE_LABELS: Record<string, string> = {
  weekday: "Weekday", saturday: "Saturday", sunday: "Sunday", holiday: "Holiday",
  weekend: "Weekend",
}

export type HourlyRow = {
  year: number
  month: number
  station: string
  hour: number
  avg_weekday_entry: number
  avg_saturday_entry: number
  avg_sunday_entry: number
  avg_weekday_exit: number
  avg_saturday_exit: number
  avg_sunday_exit: number
  avg_holiday_entries: number
  avg_holiday_exits: number
}

/** `hourly.pqt`'s rows (as hyparquet objects) → `HourlyRow`s. */
export function hourlyRows(raw: Record<string, unknown>[]): HourlyRow[] {
  const num = (v: unknown) => Number(v) || 0
  return raw.map(r => ({
    year: num(r['Year']),
    month: num(r['Month']),
    station: r['Station'] as string,
    hour: num(r['Hour']),
    avg_weekday_entry: num(r['Avg Weekday Entry']),
    avg_saturday_entry: num(r['Avg Saturday Entry']),
    avg_sunday_entry: num(r['Avg Sunday Entry']),
    avg_weekday_exit: num(r['Avg Weekday Exit']),
    avg_saturday_exit: num(r['Avg Saturday Exit']),
    avg_sunday_exit: num(r['Avg Sunday Exit']),
    avg_holiday_entries: num(r['Avg Holiday Entries']),
    avg_holiday_exits: num(r['Avg Holiday Exits']),
  }))
}

export function colKey(dayType: DayType, direction: Direction): keyof HourlyRow {
  if (dayType === "holiday") {
    return direction === "entry" ? "avg_holiday_entries" : "avg_holiday_exits"
  }
  return `avg_${dayType}_${direction}` as keyof HourlyRow
}

export type YmRange = { from: string, to: string }

/** The last `months` months present in the data, as a "YYYY-MM" range. */
export function lastMonthsRange(rows: { year: number, month: number }[], months: number): YmRange | undefined {
  if (rows.length === 0) return undefined
  let max = 0
  for (const r of rows) max = Math.max(max, r.year * 12 + r.month - 1)
  const fmt = (n: number) => `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`
  return { from: fmt(max - months + 1), to: fmt(max) }
}

/** The part of `range` the data covers: the first and last months it has within it. The hourly data can end months
 *  before the range does (`hourly.pqt` lags the monthly reports that set the page's default range). */
export function rangeInData(rows: { year: number, month: number }[], range: YmRange): YmRange | undefined {
  let lo: string | undefined
  let hi: string | undefined
  for (const r of rows) {
    const ym = `${r.year}-${String(r.month).padStart(2, '0')}`
    if (ym < range.from || ym > range.to) continue
    if (!lo || ym < lo) lo = ym
    if (!hi || ym > hi) hi = ym
  }
  return lo && hi ? { from: lo, to: hi } : undefined
}

export const hours24 = Array.from({ length: 24 }, (_, i) => i)

export interface HourlyView {
  groupBy: GroupBy
  direction: Direction
  week: boolean
  /** Stations the chart aggregates over (short names, e.g. "Christopher St."). */
  stations: string[]
  /** Raw day types (the picker's "weekend" expanded to saturday + sunday). */
  dayTypes: DayType[]
  dateRange?: YmRange
  /** 24h BY DAY TYPE: Saturday and Sunday as their own series, not merged into "Weekend" (`?hw`). */
  splitWeekend?: boolean
  /** `?hm`: the requested mode (`hourlyModes`); absent, or one the view doesn't allow: the view's default. */
  mode?: PlotMode | null
  /** `?ho`: a custom series order; applies when its kind is the view's (`hourlyOrderKind`). */
  order?: SeriesOrder | null
}

export interface HourlySeries {
  name: string
  color: string
  /** Per x (`hourlyX`); `null` where a week-axis series has no value (another day type's hours). */
  y: (number | null)[]
  /** BY STATION draws every station (the legend is a discovery surface); only active ones show. */
  active: boolean
}

export function hourlyX(week: boolean): (string | number)[] {
  return week ? WEEK_HOURS : hours24
}

/** The modes a view allows, its default first (`specs/plot-modes.md`). Stations stack (13 grouped bars an hour would
 *  be slivers). Day types' averages don't sum, so they group, except on the week axis, where they fill disjoint days
 *  (stacking leaves one bar per hour). Directions group, or stack to the station's total. */
export function hourlyModes({ groupBy, week }: Pick<HourlyView, 'groupBy' | 'week'>): PlotMode[] {
  if (groupBy === "station") return ["stack", "lines"]
  if (groupBy === "daytype") return week ? ["stack", "lines"] : ["group", "lines"]
  return ["group", "stack", "lines"]
}

/** Each kind of series' canonical order, the base `?ho`'s permutations index. */
export const DAY_TYPE_ORDER = ["Weekday", "Weekend", "Saturday", "Sunday", "Holiday"]
export const DIRECTION_ORDER = ["Entries", "Exits"]
const ORDER_KINDS: Record<string, readonly string[]> = { s: STATIONS, d: DAY_TYPE_ORDER, r: DIRECTION_ORDER }
export const hourlyOrderParam = orderParam(ORDER_KINDS)
export function hourlyOrderKind(groupBy: GroupBy): string {
  return groupBy === "station" ? "s" : groupBy === "daytype" ? "d" : "r"
}

/** How a view draws its series. */
export interface HourlyLayout {
  mode: PlotMode
  /** The legend's order, top to bottom. */
  display: string[]
  /** The series in trace order (`traceOrder`): stacks bottom-up; lines and groups as Plotly draws them. */
  traces: HourlySeries[]
  legend: "normal" | "reversed"
}

export function hourlyLayout(series: HourlySeries[], { groupBy, week, mode: requested, order }: Pick<HourlyView, 'groupBy' | 'week' | 'mode' | 'order'>): HourlyLayout {
  const mode = resolveMode(requested ?? null, hourlyModes({ groupBy, week }))
  const names = series.map(s => s.name)
  // On the week axis, day types fill their own days: the legend reads in axis order (Sun, Mon–Fri, Sat).
  const dflt = week && groupBy === "daytype" ? [...names].reverse() : defaultOrder(series, mode)
  const custom = order?.kind === hourlyOrderKind(groupBy) ? order.order : null
  const display = displayOrder(names, custom, dflt)
  const { names: traceNames, legend } = traceOrder(display, mode)
  return { mode, display, traces: inOrder(series, traceNames), legend }
}

/** The `?ho` after the legend is dragged to `dragged` (its new order, top to bottom). */
export function hourlyReorder({ groupBy, order }: Pick<HourlyView, 'groupBy' | 'order'>, display: string[], dragged: string[]): SeriesOrder {
  const kind = hourlyOrderKind(groupBy)
  const custom = order?.kind === kind ? order.order : null
  return { kind, order: reorder(fullOrder(custom, display, ORDER_KINDS[kind]), dragged) }
}

export function hourlyTitle({ groupBy, direction, week }: Pick<HourlyView, 'groupBy' | 'direction' | 'week'>): string {
  const dirLabel = direction === "entry" ? "entries" : "exits"
  const groupLabel = groupBy === "station" ? "by station" : groupBy === "daytype" ? "by day type" : "by direction"
  return week
    ? groupBy === "direction"
      ? "Avg hourly entries vs. exits, over the week"
      : `Avg hourly ${dirLabel} over the week${groupBy === "station" ? ", by station" : ""}`
    : groupBy === "direction"
    ? "Avg hourly entries vs. exits"
    : `Avg hourly ${dirLabel} ${groupLabel}`
}

/** Whether a view can split its weekend (`?hw`): 24h BY DAY TYPE, with Saturday and Sunday selected. The week axis
 *  always draws them apart; the other views average the day types together. */
export function weekendSplittable({ groupBy, week, dayTypes }: Pick<HourlyView, 'groupBy' | 'week' | 'dayTypes'>): boolean {
  return !week && groupBy === "daytype" && dayTypes.includes("saturday") && dayTypes.includes("sunday")
}

/** The series a view draws, in canonical order (`hourlyLayout` orders them for drawing). */
export function hourlySeries(
  allRows: HourlyRow[],
  { groupBy, direction, week, stations, dayTypes, dateRange, splitWeekend }: HourlyView,
  /** Day types' colors' theme (`dayTypeColors`); the app's and the cards' default is dark. */
  { dark }: { dark: boolean } = { dark: true },
): HourlySeries[] {
  const inRange = dateRange
    ? (r: HourlyRow) => {
        const ym = `${r.year}-${String(r.month).padStart(2, '0')}`
        return ym >= dateRange.from && ym <= dateRange.to
      }
    : () => true
  // Aggregating views (direction/daytype) narrow rows to the active stations. BY STATION draws one series per
  // station from all rows, so inactive stations still have data behind their legend entries.
  const inDateRange = allRows.filter(inRange)
  const filtered = inDateRange.filter(r => stations.includes(r.station))
  // Holidays fall on no fixed day of the week, so the week axis leaves them out.
  const weekDayTypes = dayTypes.filter((dt): dt is Exclude<DayType, "holiday"> => dt !== "holiday")
  // One series over x: on the day axis, averaged across the selected day types; on the week axis, each day type's
  // hours in their days' slots. `scale` turns a per-station mean into a sum over that many stations (EvE bars' "sum
  // across stations × avg across months" semantics).
  const series = (rows: HourlyRow[], col: (dt: DayType) => keyof HourlyRow, scale = 1) => week
    ? weekValues(Object.fromEntries(weekDayTypes.map(dt => [dt, hourlyMeans(rows, [r => r[col(dt)] as number], scale)])))
    : hourlyMeans(rows, dayTypes.map(dt => (r: HourlyRow) => r[col(dt)] as number), scale)

  if (groupBy === "direction") {
    // One series per direction, summed across stations × day types.
    return (["entry", "exit"] as const).map(dir => ({
      name: DIRECTION_LABELS[dir], color: DIRECTION_COLORS[dir], active: true,
      y: series(filtered, dt => colKey(dt, dir), stations.length),
    }))
  }

  if (groupBy === "station") {
    // One series per station, averaged across the selected day types.
    const activeSet = new Set(stations)
    return STATIONS.map(station => ({
      name: station, color: STATION_COLORS[station], active: activeSet.has(station),
      y: series(inDateRange.filter(r => r.station === station), dt => colKey(dt, direction)),
    }))
  }

  // BY DAY TYPE
  const dayTypeColor = dayTypeColors(dark)
  if (week) {
    // One series per day type, each filling only its own days: Sat, Weekday, Sun (`hourlyLayout`'s default legend
    // reverses them into axis order).
    const order = WEEK_SEGMENTS.map(d => d.dayType).reverse()
    return order.filter(dt => weekDayTypes.includes(dt)).map(dt => ({
      name: DAY_TYPE_LABELS[dt], color: dayTypeColor[dt], active: true,
      y: weekValues({ [dt]: hourlyMeans(filtered, [r => r[colKey(dt, direction)] as number], stations.length) }),
    }))
  }
  // One series per day type, merging sat+sun into "Weekend" when both are selected (unless split).
  const mergeWeekend = !splitWeekend && dayTypes.includes("saturday") && dayTypes.includes("sunday")
  const specs: { label: string, cols: DayType[], color: string }[] = []
  for (const dt of dayTypes) {
    if (mergeWeekend && dt === "sunday") continue
    if (mergeWeekend && dt === "saturday") {
      specs.push({ label: "Weekend", cols: ["saturday", "sunday"], color: dayTypeColor.weekend })
    } else {
      specs.push({ label: DAY_TYPE_LABELS[dt], cols: [dt], color: dayTypeColor[dt] })
    }
  }
  return specs.map(({ label, cols, color }) => ({
    name: label, color, active: true,
    y: hourlyMeans(filtered, cols.map(dt => (r: HourlyRow) => r[colKey(dt, direction)] as number), stations.length),
  }))
}

/** Where bar `j` of `n` side-by-side (grouped) bars sits, in slots from its slot's center: Plotly's default `bargap`
 *  (0.2) leaves the bars 0.8 of a slot. A lone bar, or a stack, sits at the center. */
export function barOffset(j: number, n: number): number {
  return -0.4 + (j + 0.5) * 0.8 / n
}

/** A bar the plot labels with its value: each day's tallest and shortest, and any other prominent peak (a weekday's
 *  PM rush, beside its AM one). The 24h axis is one day; the week axis three. The quiet hours' magnitude reads off the
 *  plot without a log axis. */
export interface HourlyMark {
  /** The day's tallest bar; another prominent peak; the day's shortest bar. */
  kind: "max" | "peak" | "min"
  /** The slot (index into `hourlyX`). */
  i: number
  /** The series (index into `hourlySeries`'s result) whose bar carries the label: the bar itself when grouped; the
   *  stack's top segment when stacked. */
  s: number
  /** The bar's value; a stack's total when stacked. */
  y: number
}

/** A peak besides the day's tallest gets a label when its prominence (its height over the lowest bar between it and
 *  the nearest taller one) is at least this share of the day's tallest. */
export const PEAK_PROMINENCE = 1 / 3

/** Each day's tallest bar, its other prominent peaks (`PEAK_PROMINENCE`), and its shortest bar, over the active series.
 *  Bars are stack totals when stacked; each series' bars when grouped, whose peaks are those of each hour's tallest
 *  bar. Peaks are interior to their day (the week axis's day boundaries are artificial). Ties go to the earlier bar; a
 *  day of zeros gets no marks. */
export function hourlyMarks(series: HourlySeries[], view: { week: boolean, mode: PlotMode }): HourlyMark[] {
  const stack = view.mode === "stack"
  const active = series.flatMap((s, k) => s.active ? [{ y: s.y, k }] : [])
  const n = view.week ? 72 : 24
  type Bar = Omit<HourlyMark, "kind">
  const days: Bar[][] = Array.from({ length: n / 24 }, () => [])
  for (let i = 0; i < n; i++) {
    const day = days[Math.floor(i / 24)]
    if (stack) {
      let y = 0
      let top = -1
      for (const s of active) {
        const v = s.y[i]
        if (v !== null && v !== undefined) { y += v; top = s.k }
      }
      if (top >= 0) day.push({ i, s: top, y })
    } else {
      for (const s of active) {
        const v = s.y[i]
        if (v !== null && v !== undefined) day.push({ i, s: s.k, y: v })
      }
    }
  }
  return days.flatMap(bars => {
    if (bars.length === 0) return []
    let hi = bars[0]
    let lo = bars[0]
    for (const b of bars) {
      if (b.y > hi.y) hi = b
      if (b.y < lo.y) lo = b
    }
    if (hi.y <= 0) return []
    const marks: HourlyMark[] = [{ kind: "max", ...hi }]
    for (const b of prominentPeaks(bars, hi.y * PEAK_PROMINENCE)) {
      if (b !== hi) marks.push({ kind: "peak", ...b })
    }
    if (lo !== hi) marks.push({ kind: "min", ...lo })
    return marks
  })
}

/** The day's interior local maxima (over each slot's tallest bar) whose prominence is at least `min`. */
function prominentPeaks<B extends { i: number, y: number }>(bars: B[], min: number): B[] {
  // Each slot's tallest bar, in slot order.
  const tops: B[] = []
  for (const b of bars) {
    const last = tops[tops.length - 1]
    if (last?.i === b.i) { if (b.y > last.y) tops[tops.length - 1] = b }
    else tops.push(b)
  }
  // The lowest bar between `k` and the nearest taller one in direction `d`; undefined if none is taller.
  const col = (k: number, d: 1 | -1): number | undefined => {
    let lo = Infinity
    for (let j = k + d; j >= 0 && j < tops.length; j += d) {
      if (tops[j].y > tops[k].y) return lo
      lo = Math.min(lo, tops[j].y)
    }
    return undefined
  }
  return tops.filter((t, k) => {
    if (k === 0 || k === tops.length - 1) return false
    if (!(t.y > tops[k - 1].y && t.y >= tops[k + 1].y)) return false
    const cols = [col(k, -1), col(k, 1)].filter((c): c is number => c !== undefined)
    // The day's tallest has no taller bar either way (and is labelled already).
    return cols.length > 0 && t.y - Math.max(...cols) >= min
  })
}
