/**
 * The `/bt` page's data and plots, DOM-free: its crossings and vehicle types, URL params, `bt-traffic.pqt` /
 * `bt-ezpass.pqt` rows, and the traffic and by-month plots' series. `BridgeTunnel` draws them, as do the Worker's `/bt`
 * cards.
 */
import { codeParam, codesParam } from "use-prms/core"
import { rollingAvg } from "./rolling-avg"

// Ordered smallest → largest for stacking (smallest at bottom)
export const CROSSINGS = [
  "Bayonne Bridge",
  "Outerbridge Crossing",
  "Goethals Bridge",
  "Holland Tunnel",
  "Lincoln Tunnel",
  "George Washington Bridge",
] as const

export const CROSSING_COLORS: Record<string, string> = {
  "George Washington Bridge": "#636efa",
  "Lincoln Tunnel": "#EF553B",
  "Holland Tunnel": "#00cc96",
  "Goethals Bridge": "#ab63fa",
  "Outerbridge Crossing": "#FFA15A",
  "Bayonne Bridge": "#19d3f3",
}

export const CROSSING_ABBREV: Record<string, string> = {
  "George Washington Bridge": "GWB",
  "Lincoln Tunnel": "Lincoln",
  "Holland Tunnel": "Holland",
  "Goethals Bridge": "Goethals",
  "Outerbridge Crossing": "Outerbridge",
  "Bayonne Bridge": "Bayonne",
}

export const ABBREV_TO_CROSSING: Record<string, string> = Object.fromEntries(
  Object.entries(CROSSING_ABBREV).map(([k, v]) => [v, k])
)

export const HUDSON_CROSSINGS = ["Holland Tunnel", "Lincoln Tunnel", "George Washington Bridge"] as const
export const SI_CROSSINGS = ["Bayonne Bridge", "Outerbridge Crossing", "Goethals Bridge"] as const

// Ordered smallest → largest for stacking
export const VEHICLE_TYPES = ["Buses", "Trucks", "Automobiles"] as const

export const VEHICLE_TYPE_COLORS: Record<string, string> = {
  "Automobiles": "#636efa",
  "Buses": "#EF553B",
  "Trucks": "#00cc96",
}

export const VEHICLE_TYPE_ABBREV: Record<string, string> = {
  "Automobiles": "Autos",
  "Buses": "Buses",
  "Trucks": "Trucks",
}

export const ABBREV_TO_TYPE: Record<string, string> = Object.fromEntries(
  Object.entries(VEHICLE_TYPE_ABBREV).map(([k, v]) => [v, k])
)

/** A crossing subset's names ("Lincoln, Holland"); "" for all or none. */
export function btCrossingSubtitle(crossings: readonly string[]): string {
  if (crossings.length > 0 && crossings.length < CROSSINGS.length) {
    return crossings.map(c => CROSSING_ABBREV[c] ?? c).join(", ")
  }
  return ""
}

/** A vehicle-type subset's names ("Autos, Trucks"); "" for all or none. */
export function btTypeSuffix(types: readonly string[]): string {
  if (types.length > 0 && types.length < VEHICLE_TYPES.length) {
    return types.map(t => VEHICLE_TYPE_ABBREV[t] ?? t).join(", ")
  }
  return ""
}

// --- URL params ---

export type BtMode = "traffic" | "vs2019" | "ezpass"
export type StackBy = "crossing" | "vehicle"
export type BtTimeRange = "all" | "recent"
export const btModeParam = codeParam<BtMode>("traffic", { traffic: "t", vs2019: "v", ezpass: "e" })
export const stackByParam = codeParam<StackBy>("crossing", { crossing: "c", vehicle: "v" })
export const btTimeRangeParam = codeParam<BtTimeRange>("all", { all: "a", recent: "r" })

export const crossingsParam = codesParam<string>(
  [...CROSSINGS],
  {
    "George Washington Bridge": "g",
    "Lincoln Tunnel": "l",
    "Holland Tunnel": "h",
    "Goethals Bridge": "o",
    "Outerbridge Crossing": "u",
    "Bayonne Bridge": "b",
  },
)

export const vehicleTypesParam = codesParam<string>(
  [...VEHICLE_TYPES],
  {
    "Automobiles": "a",
    "Buses": "b",
    "Trucks": "t",
  },
)

// --- Rows ---

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

const MONTH_ORDER: Record<string, number> = Object.fromEntries(MONTHS.map((m, i) => [m, i + 1]))

export type TrafficRow = { crossing: string, type: string, year: number, month: string, count: number }

const monthKey = (year: number, month: string) => year * 12 + (MONTH_ORDER[month] ?? 0)

/** `bt-traffic.pqt`'s rows (less its "All Crossings" and "Total Vehicles" sums), in month order, through the last
 *  month with traffic: the file carries the rest of its last year as zeros, which would read as a month of none. */
export function trafficRows(raw: Record<string, unknown>[]): TrafficRow[] {
  const rows = raw
    .filter(r => r['Crossing'] !== 'All Crossings' && r['Type'] !== 'Total Vehicles')
    .map(r => ({
      crossing: r['Crossing'] as string,
      type: r['Type'] as string,
      year: Number(r['Year']),
      month: r['Month'] as string,
      count: Number(r['Count']),
    }))
    .sort((a, b) => a.year - b.year || (MONTH_ORDER[a.month] ?? 0) - (MONTH_ORDER[b.month] ?? 0))
  let last = -1
  for (const r of rows) if (r.count > 0) last = Math.max(last, monthKey(r.year, r.month))
  return rows.filter(r => monthKey(r.year, r.month) <= last)
}

export type EZPassRow = { crossing: string, year: number, pct: number }

/** `bt-ezpass.pqt`'s annual rows, by year. */
export function ezpassRows(raw: Record<string, unknown>[]): EZPassRow[] {
  return raw
    .filter(r => r['Month'] === 'Annual')
    .map(r => ({
      crossing: r['Crossing'] as string,
      year: Number(r['Year']),
      pct: Number(r['E-Z Pass Percent']),
    }))
    .sort((a, b) => a.year - b.year)
}

/** The first of the month after the data's last: the traffic plot's right edge, and the 2019 baseline's end. */
export function dataEnd(rows: readonly TrafficRow[]): Date {
  const last = rows[rows.length - 1]
  return last ? new Date(last.year, MONTH_ORDER[last.month], 1) : new Date(2026, 0, 1)
}

/** "2011–Sep 2026": the data's span, for the page's subtitle. */
export function dataRangeLabel(rows: readonly TrafficRow[]): string | null {
  const first = rows.find(r => r.count > 0)
  const last = rows[rows.length - 1]
  return first && last ? `${first.year}–${last.month} ${last.year}` : null
}

// --- Series ---

/** One legend item's series: months (`Date`s) or, for E-ZPass, years. `visible`: in the selection (the rest stay in
 *  the legend, greyed). */
export interface BtSeries<X = Date> {
  /** The legend's name (`CROSSING_ABBREV`, `VEHICLE_TYPE_ABBREV`). */
  name: string
  color: string
  x: X[]
  y: number[]
  visible: boolean
}

/** What the traffic plot's series depend on: its stacked dimension, and the crossings and types selected (empty:
 *  all). */
export interface TrafficSelection {
  stackBy: StackBy
  crossings: readonly string[]
  types: readonly string[]
}

/** The stacked dimension's items (all of them: the legend keeps the unselected), which of them are selected, and the
 *  rows the other dimension's selection leaves (pinning Lincoln, then stacking by vehicle, shows Lincoln's vehicles). */
function stackDims(rows: readonly TrafficRow[], { stackBy, crossings, types }: TrafficSelection) {
  const activeCrossings = crossings.length > 0 ? crossings : CROSSINGS
  const activeTypes = types.length > 0 ? types : VEHICLE_TYPES
  return stackBy === "vehicle"
    ? {
      dims: VEHICLE_TYPES, selected: activeTypes, abbrev: VEHICLE_TYPE_ABBREV, colors: VEHICLE_TYPE_COLORS,
      dimOf: (r: TrafficRow) => r.type, rows: rows.filter(r => activeCrossings.includes(r.crossing)),
    }
    : {
      dims: CROSSINGS, selected: activeCrossings, abbrev: CROSSING_ABBREV, colors: CROSSING_COLORS,
      dimOf: (r: TrafficRow) => r.crossing, rows: rows.filter(r => activeTypes.includes(r.type)),
    }
}

const monthDate = (year: number, month: string) => new Date(year, MONTHS.indexOf(month), 1)

/** Sums of `rows` per (item, month), each item's months in order. */
function monthlySums(rows: readonly TrafficRow[], dimOf: (r: TrafficRow) => string): Map<string, { date: Date, count: number }[]> {
  const sums = new Map<string, Map<number, { date: Date, count: number }>>()
  for (const r of rows) {
    let m = sums.get(dimOf(r))
    if (!m) sums.set(dimOf(r), m = new Map())
    const k = monthKey(r.year, r.month)
    const e = m.get(k)
    if (e) e.count += r.count
    else m.set(k, { date: monthDate(r.year, r.month), count: r.count })
  }
  return new Map([...sums].map(([dim, m]) => [dim, [...m.entries()].sort(([a], [b]) => a - b).map(([, e]) => e)]))
}

/** The traffic view: each crossing's (or vehicle type's) monthly count, bottom of the stack first. */
export function trafficSeries(rows: readonly TrafficRow[], sel: TrafficSelection): BtSeries[] {
  const { dims, selected, abbrev, colors, dimOf, rows: dimRows } = stackDims(rows, sel)
  const sums = monthlySums(dimRows, dimOf)
  return dims.flatMap(dim => {
    const es = sums.get(dim)
    if (!es) return []
    return [{ name: abbrev[dim], color: colors[dim], x: es.map(e => e.date), y: es.map(e => e.count), visible: selected.includes(dim) }]
  })
}

/** The visible stack's total per month (`series` share their months). */
export function stackTotals(series: readonly BtSeries[]): number[] {
  const shown = series.filter(s => s.visible)
  const n = shown.length ? shown[0].y.length : 0
  return Array.from({ length: n }, (_, i) => shown.reduce((sum, s) => sum + (s.y[i] ?? 0), 0))
}

/** The 12-month rolling average over the visible stack. */
export function stackAvg(series: readonly BtSeries[]): (number | null)[] {
  return rollingAvg(stackTotals(series), 12)
}

/** The vs.-2019 view: each item's months from 2020 on, as a share of its own 2019 month. */
export function vs2019Series(rows: readonly TrafficRow[], sel: TrafficSelection): BtSeries[] {
  const { dims, selected, abbrev, colors, dimOf, rows: dimRows } = stackDims(rows, sel)
  const base = monthlySums(dimRows.filter(r => r.year === 2019), dimOf)
  const sums = monthlySums(dimRows.filter(r => r.year >= 2020), dimOf)
  return dims.flatMap(dim => {
    const es = sums.get(dim)
    const bs = base.get(dim)
    if (!es || !bs) return []
    const points = es.flatMap(e => {
      const b = bs.find(b => b.date.getMonth() === e.date.getMonth())?.count
      return b ? [{ date: e.date, pct: e.count / b }] : []
    })
    return [{ name: abbrev[dim] ?? dim, color: colors[dim], x: points.map(p => p.date), y: points.map(p => p.pct), visible: selected.includes(dim) }]
  })
}

/** The E-ZPass view: each crossing's yearly E-ZPass share (a ratio), in stack order. */
export function ezpassSeries(rows: readonly EZPassRow[], crossings: readonly string[]): BtSeries<number>[] {
  const selected = crossings.length > 0 ? crossings : CROSSINGS
  return CROSSINGS.flatMap(crossing => {
    const rs = rows.filter(r => r.crossing === crossing)
    if (!rs.length) return []
    return [{
      name: CROSSING_ABBREV[crossing], color: CROSSING_COLORS[crossing],
      x: rs.map(r => r.year), y: rs.map(r => r.pct / 100), visible: selected.includes(crossing),
    }]
  })
}

export function trafficTitle(mode: BtMode, stackBy: StackBy): string {
  const stackLabel = stackBy === "vehicle" ? "vehicle type" : "crossing"
  return mode === "ezpass"
    ? "E-ZPass adoption by crossing"
    : mode === "vs2019"
      ? `% of 2019, by ${stackLabel}`
      : `Monthly traffic by ${stackLabel}`
}

export const MONTHLY_TITLE = "Monthly traffic, by month"

/** The by-month plot's years: each a count per calendar month (0 where none), less years without any. */
/** Each year's monthly totals; `null` for a month not reported (yet): no bar, and a gap in a line. */
export function monthlyByYear(rows: readonly TrafficRow[], crossings: readonly string[], types: readonly string[]): { year: number, y: (number | null)[] }[] {
  const activeCrossings = crossings.length > 0 ? crossings : CROSSINGS
  const activeTypes = types.length > 0 ? types : VEHICLE_TYPES
  const sums = new Map<number, (number | null)[]>()
  for (const r of rows) {
    if (!activeCrossings.includes(r.crossing) || !activeTypes.includes(r.type)) continue
    let ys = sums.get(r.year)
    if (!ys) sums.set(r.year, ys = new Array(12).fill(null))
    const i = MONTH_ORDER[r.month] - 1
    ys[i] = (ys[i] ?? 0) + r.count
  }
  return [...sums.entries()]
    .sort(([a], [b]) => a - b)
    .filter(([, ys]) => ys.some(v => v !== null && v !== 0))
    .map(([year, y]) => ({ year, y }))
}
