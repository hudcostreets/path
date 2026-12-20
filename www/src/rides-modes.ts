/** The rides plot's modes and series order (`specs/plot-modes.md`), DOM-free so a Worker card can share them. */
import type { PlotMode } from "pltly/core"
import { DAY_TYPE_ORDER } from "./hourly-view"
import { orderParam } from "./series-order"
import { STATIONS, displayName } from "./stations"

/** The modes a view allows, its default first. Stations' averages and totals both sum to the system's, so they stack
 *  or draw lines; so do day types' totals. Day types' averages, and every recovery ratio, don't sum: lines only. */
export function ridesModes(groupBy: "station" | "daytype", metric: "avg" | "total" | "pct2019"): PlotMode[] {
  if (metric === "pct2019") return ["lines"]
  if (groupBy === "station") return metric === "total" ? ["stack", "lines"] : ["lines", "stack"]
  return metric === "total" ? ["stack", "lines"] : ["lines"]
}

/** `?ro`: a custom series order, of stations (`s`, as the legend names them) or day types (`d`). */
export const ridesOrderParam = orderParam({ s: (STATIONS as readonly string[]).map(displayName), d: DAY_TYPE_ORDER })
