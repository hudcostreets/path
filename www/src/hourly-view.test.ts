import { describe, expect, it } from "vitest"
import { type HourlyRow, hourlyBarmode, hourlySeries, hourlyTitle, lastMonthsRange, rangeInData } from "./hourly-view"

/** A row whose every column is `v` (entries) / `2v` (exits), so averages are easy to read off. */
function row(year: number, month: number, station: string, hour: number, v: number): HourlyRow {
  return {
    year, month, station, hour,
    avg_weekday_entry: v, avg_saturday_entry: v / 2, avg_sunday_entry: v / 4,
    avg_weekday_exit: 2 * v, avg_saturday_exit: v, avg_sunday_exit: v / 2,
    avg_holiday_entries: v / 10, avg_holiday_exits: v / 5,
  }
}

// Two stations, hours 0 and 8, two months (only 2026-05 is in range below).
const ROWS: HourlyRow[] = [
  row(2026, 5, "Grove Street", 0, 40), row(2026, 5, "Grove Street", 8, 4000),
  row(2026, 5, "Hoboken", 0, 20), row(2026, 5, "Hoboken", 8, 2000),
  row(2026, 4, "Grove Street", 0, 999), row(2026, 4, "Grove Street", 8, 999),
]
const MAY = { from: "2026-05", to: "2026-05" }
const BOTH = ["Grove Street", "Hoboken"]
/** Hours 0 and 8 of a 24-value day; the fixtures have no other hours. */
const day = (h0: number, h8: number) => Array.from({ length: 24 }, (_, h) => h === 0 ? h0 : h === 8 ? h8 : 0)

describe("hourlySeries", () => {
  it("by day type, 24h: weekend merges sat + sun; values sum over the selected stations", () => {
    const series = hourlySeries(ROWS, { groupBy: "daytype", direction: "entry", week: false, stations: BOTH, dayTypes: ["weekday", "saturday", "sunday"], dateRange: MAY })
    expect(series.map(({ name, color }) => [name, color])).toEqual([["Weekday", "#ef4444"], ["Weekend", "#3b82f6"]])
    expect(series[0].y).toEqual(day(60, 6000))
    // (v/2 + v/4) / 2 per station, × 2 stations: 30 → 22.5 → 23 (rounded), 3000 → 2250
    expect(series[1].y).toEqual(day(23, 2250))
  })

  it("by direction: entries and exits", () => {
    const series = hourlySeries(ROWS, { groupBy: "direction", direction: "entry", week: false, stations: ["Hoboken"], dayTypes: ["weekday"], dateRange: MAY })
    expect(series.map(s => [s.name, s.y[8]])).toEqual([["Entries", 2000], ["Exits", 4000]])
  })

  it("by station: every station, the filter marking which are active", () => {
    const series = hourlySeries(ROWS, { groupBy: "station", direction: "exit", week: false, stations: ["Hoboken"], dayTypes: ["weekday"], dateRange: MAY })
    expect(series.length).toBe(13)
    expect(series.filter(s => s.active).map(s => s.name)).toEqual(["Hoboken"])
    expect(series.find(s => s.name === "Grove Street")!.y).toEqual(day(80, 8000))
  })

  it("week axis, by day type: Sat, Weekday, Sun, each only in its own 24h segment", () => {
    const series = hourlySeries(ROWS, { groupBy: "daytype", direction: "entry", week: true, stations: ["Grove Street"], dayTypes: ["weekday", "saturday", "sunday", "holiday"], dateRange: MAY })
    expect(series.map(s => s.name)).toEqual(["Saturday", "Weekday", "Sunday"])
    const none = Array(24).fill(null)
    expect(series[2].y).toEqual([...day(10, 1000), ...none, ...none])
    expect(series[1].y).toEqual([...none, ...day(40, 4000), ...none])
    expect(series[0].y).toEqual([...none, ...none, ...day(20, 2000)])
  })
})

describe("hourlyTitle / hourlyBarmode", () => {
  it("names the view as the plot's heading does", () => {
    expect([
      hourlyTitle({ groupBy: "daytype", direction: "entry", week: true }),
      hourlyTitle({ groupBy: "station", direction: "exit", week: true }),
      hourlyTitle({ groupBy: "direction", direction: "entry", week: true }),
      hourlyTitle({ groupBy: "station", direction: "entry", week: false }),
      hourlyTitle({ groupBy: "direction", direction: "exit", week: false }),
    ]).toEqual([
      "Avg hourly entries over the week",
      "Avg hourly exits over the week, by station",
      "Avg hourly entries vs. exits, over the week",
      "Avg hourly entries by station",
      "Avg hourly entries vs. exits",
    ])
    expect([
      hourlyBarmode({ groupBy: "station", week: false }),
      hourlyBarmode({ groupBy: "daytype", week: true }),
      hourlyBarmode({ groupBy: "daytype", week: false }),
      hourlyBarmode({ groupBy: "direction", week: true }),
    ]).toEqual(["stack", "stack", "group", "group"])
  })
})

describe("lastMonthsRange", () => {
  it("ends at the data's last month", () => {
    expect(lastMonthsRange(ROWS, 12)).toEqual({ from: "2025-06", to: "2026-05" })
    expect(lastMonthsRange(ROWS, 60)).toEqual({ from: "2021-06", to: "2026-05" })
    expect(lastMonthsRange([], 12)).toBeUndefined()
  })
})

describe("rangeInData", () => {
  it("cuts a range to the months the data has in it", () => {
    expect([
      rangeInData(ROWS, { from: "2021-12", to: "2026-11" }),
      rangeInData(ROWS, { from: "2026-05", to: "2026-05" }),
      rangeInData(ROWS, { from: "2026-06", to: "2026-11" }),
    ]).toEqual([{ from: "2026-04", to: "2026-05" }, { from: "2026-05", to: "2026-05" }, undefined])
  })
})
