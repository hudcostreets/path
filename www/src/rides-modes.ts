/** The rides plot's modes and series order (`specs/done/plot-modes.md`), DOM-free so a Worker card can share them. */
import type { PlotMode } from "pltly/core"
import { DAY_TYPE_ORDER } from "./hourly-view"
import { type SeriesOrder, orderParam, seriesReorder } from "./series-order"
import { STATIONS, displayName } from "./stations"

/** The modes a view allows, its default first. Stations' averages and totals both sum to the system's, so they stack
 *  or draw lines; so do day types' totals. Day types' averages, and every recovery ratio, don't sum: lines only. */
export function ridesModes(groupBy: "station" | "daytype", metric: "avg" | "total" | "pct2019"): PlotMode[] {
  if (metric === "pct2019") return ["lines"]
  if (groupBy === "station") return metric === "total" ? ["stack", "lines"] : ["lines", "stack"]
  return metric === "total" ? ["stack", "lines"] : ["lines"]
}

/** Each kind of series' canonical order: stations (`s`, as the legend names them), day types (`d`). */
const ORDER_KINDS: Record<"s" | "d", readonly string[]> = { s: (STATIONS as readonly string[]).map(displayName), d: DAY_TYPE_ORDER }

/** `?ro`: a custom series order, a permutation of one of `ORDER_KINDS`. */
export const ridesOrderParam = orderParam(ORDER_KINDS)

/** The `?ro` after the legend (showing `display`) is dragged to `dragged` (its new order, top to bottom). */
export function ridesReorder(groupBy: "station" | "daytype", order: SeriesOrder | null, display: readonly string[], dragged: readonly string[]): SeriesOrder {
  const kind = groupBy === "station" ? "s" : "d"
  return seriesReorder(kind, order, display, dragged, ORDER_KINDS[kind])
}
