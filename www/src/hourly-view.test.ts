import { describe, expect, it } from "vitest"
import { type HourlyRow, type HourlySeries, barOffset, hourlyLayout, hourlyMarks, hourlyModes, hourlyReorder, hourlySeries, hourlyTitle, lastMonthsRange, rangeInData, weekendSplittable } from "./hourly-view"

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
    expect(series.map(({ name, color }) => [name, color])).toEqual([["Weekday", "#ff633b"], ["Weekend", "#5f9bff"]])
    expect(series[0].y).toEqual(day(60, 6000))
    // (v/2 + v/4) / 2 per station, × 2 stations: 30 → 22.5 → 23 (rounded), 3000 → 2250
    expect(series[1].y).toEqual(day(23, 2250))
  })

  it("by day type, 24h, weekend split: Saturday and Sunday apart, in the week axis's colors", () => {
    const series = hourlySeries(ROWS, { groupBy: "daytype", direction: "entry", week: false, stations: BOTH, dayTypes: ["weekday", "saturday", "sunday"], dateRange: MAY, splitWeekend: true })
    expect(series.map(({ name, color }) => [name, color])).toEqual([["Weekday", "#ff633b"], ["Saturday", "#5f9bff"], ["Sunday", "#ff3fc6"]])
    expect(series.map(s => s.y)).toEqual([day(60, 6000), day(30, 3000), day(15, 1500)])
  })

  it("by day type, light mode: the darker light-theme colors", () => {
    const view = { groupBy: "daytype", direction: "entry", week: false, stations: BOTH, dayTypes: ["weekday", "saturday", "sunday", "holiday"], dateRange: MAY, splitWeekend: true } as const
    const series = hourlySeries(ROWS, { ...view, dayTypes: [...view.dayTypes] }, { dark: false })
    expect(series.map(({ name, color }) => [name, color])).toEqual([["Weekday", "#e03c02"], ["Saturday", "#1770f8"], ["Sunday", "#c40395"], ["Holiday", "#02a672"]])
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

describe("weekendSplittable", () => {
  it("24h, by day type, with Saturday and Sunday selected", () => {
    const weekend: ("saturday" | "sunday" | "weekday")[] = ["weekday", "saturday", "sunday"]
    expect([
      weekendSplittable({ groupBy: "daytype", week: false, dayTypes: weekend }),
      weekendSplittable({ groupBy: "daytype", week: true, dayTypes: weekend }),
      weekendSplittable({ groupBy: "direction", week: false, dayTypes: weekend }),
      weekendSplittable({ groupBy: "station", week: false, dayTypes: weekend }),
      weekendSplittable({ groupBy: "daytype", week: false, dayTypes: ["weekday", "holiday"] }),
    ]).toEqual([true, false, false, false, false])
  })
})

describe("hourlyTitle / hourlyModes", () => {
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
      hourlyModes({ groupBy: "station", week: false }),
      hourlyModes({ groupBy: "station", week: true }),
      hourlyModes({ groupBy: "daytype", week: true }),
      hourlyModes({ groupBy: "daytype", week: false }),
      hourlyModes({ groupBy: "direction", week: true }),
    ]).toEqual([["stack", "group", "lines"], ["stack", "lines"], ["stack", "lines"], ["group", "lines"], ["group", "stack", "lines"]])
  })
})

describe("hourlyLayout / hourlyReorder", () => {
  const s = (name: string, total: number): HourlySeries => ({ name, color: "#000", y: [total], active: true })
  const names = ({ display, traces, legend, mode }: ReturnType<typeof hourlyLayout>) => ({ mode, display, traces: traces.map(t => t.name), legend })

  it("stacks stations largest at the bottom, the legend mirroring the stack", () => {
    const series = [s("Christopher St.", 1), s("WTC", 9), s("Hoboken", 4)]
    expect(names(hourlyLayout(series, { groupBy: "station", week: false }))).toEqual({
      mode: "stack", display: ["Christopher St.", "Hoboken", "WTC"], traces: ["WTC", "Hoboken", "Christopher St."], legend: "reversed",
    })
    expect(names(hourlyLayout(series, { groupBy: "station", week: false, mode: "lines" }))).toEqual({
      mode: "lines", display: ["WTC", "Hoboken", "Christopher St."], traces: ["Christopher St.", "Hoboken", "WTC"], legend: "reversed",
    })
  })

  it("groups day types in canonical order, left to right as the legend reads; a disallowed mode falls back", () => {
    const series = [s("Weekday", 9), s("Weekend", 4)]
    expect(names(hourlyLayout(series, { groupBy: "daytype", week: false, mode: "stack" }))).toEqual({
      mode: "group", display: ["Weekday", "Weekend"], traces: ["Weekday", "Weekend"], legend: "normal",
    })
  })

  it("keeps the week axis's day types in axis order", () => {
    const series = [s("Saturday", 3), s("Weekday", 9), s("Sunday", 2)]
    expect(names(hourlyLayout(series, { groupBy: "daytype", week: true }))).toEqual({
      mode: "stack", display: ["Sunday", "Weekday", "Saturday"], traces: ["Saturday", "Weekday", "Sunday"], legend: "reversed",
    })
  })

  it("applies a custom order of the view's kind only; a drag reorders the shown series in their slots", () => {
    const series = [s("Weekday", 9), s("Weekend", 4)]
    const order = { kind: "d", order: ["Holiday", "Weekend", "Sunday", "Saturday", "Weekday"] }
    expect(hourlyLayout(series, { groupBy: "daytype", week: false, order }).display).toEqual(["Weekend", "Weekday"])
    expect(hourlyLayout(series, { groupBy: "direction", week: false, order }).display).toEqual(["Weekday", "Weekend"])
    expect(hourlyReorder({ groupBy: "daytype", order }, ["Weekend", "Weekday"], ["Weekday", "Weekend"])).toEqual(
      { kind: "d", order: ["Holiday", "Weekday", "Sunday", "Saturday", "Weekend"] },
    )
    expect(hourlyReorder({ groupBy: "daytype", order: null }, ["Weekday", "Weekend"], ["Weekend", "Weekday"])).toEqual(
      { kind: "d", order: ["Weekend", "Weekday", "Saturday", "Sunday", "Holiday"] },
    )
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

describe("hourlyMarks", () => {
  /** A series over `n` slots: `vals` at their slots, `fill` elsewhere. */
  const ser = (name: string, n: number, vals: Record<number, number>, fill: number | null = 1, active = true): HourlySeries =>
    ({ name, color: "#000", active, y: Array.from({ length: n }, (_, i) => vals[i] ?? fill) })

  it("week axis, stacked day types: each day's tallest and shortest, on the series that fills that day", () => {
    // Trace order Sat, Weekday, Sun; each fills only its own day (slots 0-23 Sun, 24-47 Mon–Fri, 48-71 Sat).
    const own = (d: number, vals: Record<number, number>, fill: number) =>
      Array.from({ length: 72 }, (_, i) => Math.floor(i / 24) === d ? (vals[i] ?? fill) : null)
    const series: HourlySeries[] = [
      { name: "Saturday", color: "#000", active: true, y: own(2, { 65: 900, 52: 40 }, 100) },
      { name: "Weekday", color: "#000", active: true, y: own(1, { 32: 27000, 27: 230 }, 5000) },
      { name: "Sunday", color: "#000", active: true, y: own(0, { 17: 650, 4: 30 }, 100) },
    ]
    expect(hourlyMarks(series, { week: true, mode: "stack" })).toEqual([
      { kind: "max", i: 17, s: 2, y: 650 },
      { kind: "min", i: 4, s: 2, y: 30 },
      { kind: "max", i: 32, s: 1, y: 27000 },
      { kind: "min", i: 27, s: 1, y: 230 },
      { kind: "max", i: 65, s: 0, y: 900 },
      { kind: "min", i: 52, s: 0, y: 40 },
    ])
  })

  it("stacked by station: totals over active stations, labelled on the stack's top active segment", () => {
    const series = [
      ser("A", 24, { 8: 50, 3: 0 }),
      ser("B", 24, { 8: 70, 3: 1 }),
      // Inactive: in neither the totals nor the label's carrier.
      ser("C", 24, { 8: 9999, 3: 9999 }, 1, false),
    ]
    expect(hourlyMarks(series, { week: false, mode: "stack" })).toEqual([
      { kind: "max", i: 8, s: 1, y: 120 },
      { kind: "min", i: 3, s: 1, y: 1 },
    ])
  })

  it("grouped: the day's tallest and shortest bars, whichever series they're in; ties go to the earlier bar", () => {
    const series = [
      ser("Weekday", 24, { 8: 4370, 3: 12 }, 500),
      ser("Weekend", 24, { 11: 1000, 3: 12, 4: 9 }, 500),
    ]
    expect(hourlyMarks(series, { week: false, mode: "group" })).toEqual([
      { kind: "max", i: 8, s: 0, y: 4370 },
      { kind: "min", i: 4, s: 1, y: 9 },
    ])
    const tied = [ser("Entries", 24, {}, 5), ser("Exits", 24, {}, 5)]
    expect(hourlyMarks(tied, { week: false, mode: "group" })).toEqual([
      { kind: "max", i: 0, s: 0, y: 5 },
    ])
  })

  it("a second peak gets a label when it stands a third of the day's max above the dip before a taller bar", () => {
    const series = [ser("A", 24, {
      0: 100, 1: 50, 2: 20, 3: 40, 4: 80, 5: 150, 6: 250, 7: 600, 8: 1000, 9: 400,
      // A bump 50 over the 300s around it: not prominent.
      11: 350,
      16: 500, 17: 800, 18: 450,
      // A rise at the day's edge: not a peak (no bar after it).
      21: 200, 22: 150, 23: 700,
    }, 300)]
    expect(hourlyMarks(series, { week: false, mode: "stack" })).toEqual([
      { kind: "max", i: 8, s: 0, y: 1000 },
      // 800 − 300 (the dip between it and 1000) = 500 ≥ 1000 / 3
      { kind: "peak", i: 17, s: 0, y: 800 },
      { kind: "min", i: 2, s: 0, y: 20 },
    ])
  })

  it("grouped: peaks are those of each hour's tallest bar, labelled on that bar", () => {
    // Entries peak at 8 and 17. Exits peak an hour later and lower: not peaks of the hours' tallest bars (each sits
    // just after a taller Entries bar).
    const series = [
      ser("Entries", 24, { 8: 1000, 17: 900, 12: 100 }, 200),
      ser("Exits", 24, { 9: 950, 18: 850, 12: 100, 3: 5 }, 200),
    ]
    expect(hourlyMarks(series, { week: false, mode: "group" })).toEqual([
      { kind: "max", i: 8, s: 0, y: 1000 },
      { kind: "peak", i: 17, s: 0, y: 900 },
      { kind: "min", i: 3, s: 1, y: 5 },
    ])
  })

  it("a day with no bars, or only zeros, gets no marks", () => {
    expect(hourlyMarks([ser("A", 24, {}, 0)], { week: false, mode: "stack" })).toEqual([])
    expect(hourlyMarks([ser("A", 24, {}, null)], { week: false, mode: "group" })).toEqual([])
  })
})

describe("barOffset", () => {
  it("centers a lone bar; splits a slot's 0.8 among grouped bars", () => {
    expect(barOffset(0, 1)).toBe(0)
    expect([barOffset(0, 2), barOffset(1, 2)].map(x => +x.toFixed(6))).toEqual([-0.2, 0.2])
  })
})
