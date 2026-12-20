/** A station page's recovery, rides and rank plots, past what `rides-view.ts` shapes: their baseline, titles and
 *  subtitles, and the rank plot's ranks. DOM-free: `StationPage` plots these, and the Worker draws the same as their
 *  OG cards (`worker/og/station.ts`). */
import type { PlotMode } from "pltly/core"
import { DAY_TYPES, DAY_TYPE_LABELS, dayCols } from "./dayTypes"
import { DEFAULT_BASELINE_YEARS, type ProcessedData, baselineLabel, sumAcrossDayTypes } from "./rides-view"
import { STATIONS } from "./stations"

/** The home page's default recovery baseline: 2017–19, less the station-months affected by known service disruptions
 *  (`DEFAULT_EXCLUSIONS`). */
export const BASELINE_YEARS = DEFAULT_BASELINE_YEARS
export const BASELINE_LABEL = baselineLabel(BASELINE_YEARS)

export const NUM_STATIONS = STATIONS.length

export const RECOVERY_TITLE = `Ridership vs. ${BASELINE_LABEL}`
export const RECOVERY_SUBTITLE = `Avg daily rides vs. the same calendar month's ${BASELINE_LABEL} average, by day type`

/** The day types a plot sums: "all days", or the selection's columns ("Weekday + Weekend"). */
export function dayTypeText(dayTypes: readonly string[]): string {
  return dayTypes.length === DAY_TYPES.length
    ? "all days"
    : dayCols(dayTypes).map(c => DAY_TYPE_LABELS[c]).join(" + ")
}

export function stationRidesTitle(metric: "avg" | "total"): string {
  return metric === "avg" ? "Avg rides per day" : "Monthly rides"
}

export function stationRidesSubtitle(mode: PlotMode, dayTypes: readonly string[]): string {
  return mode === "stack" ? `By day type, with 12-month rolling average (${dayTypeText(dayTypes)})` : "By day type"
}

export const RANK_TITLE = `Rank among ${NUM_STATIONS} stations`

export function rankSubtitle(dayTypes: readonly string[]): string {
  return `By monthly rides (${dayTypeText(dayTypes)}); #1 = busiest`
}

export interface StationRanks {
  months: Date[]
  /** 1 = busiest. */
  ranks: number[]
  /** The station's rides those months. */
  rides: number[]
}

/** `station`'s rank (1 = busiest) among all stations each month, by total rides summed over `dayTypes`. */
export function stationRanks(processed: ProcessedData, station: string, dayTypes: readonly string[]): StationRanks | null {
  const sd = processed.stations.get(station)
  if (!sd) return null
  const others = (STATIONS as readonly string[]).map(s => processed.stations.get(s)).filter(d => d !== undefined)
  const ranks: number[] = []
  const rides: number[] = []
  for (let i = 0; i < sd.months.length; i++) {
    const v = sumAcrossDayTypes(sd, "total", dayTypes, i)
    let rank = 1
    for (const o of others) {
      if (o !== sd && sumAcrossDayTypes(o, "total", dayTypes, i) > v) rank++
    }
    ranks.push(rank)
    rides.push(v)
  }
  return { months: sd.months, ranks, rides }
}
