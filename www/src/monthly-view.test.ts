import { describe, expect, it } from "vitest"
import { type MonthlyRow, monthMeans, monthlyDayTypesLabel, monthlyRows, monthlySeries, monthlyTitle } from "./monthly-view"
import { yearColor } from "./year-color"

/** `all.pqt`'s row: weekday average `w`; a weekend day's half that (Saturday 0.6 w, Sunday 0.4 w); a holiday's a fifth.
 *  Totals: 20 weekdays, 9 weekend days (4 Saturdays, 5 Sundays), a holiday. */
function allRow(ym: string, station: string, w: number): Record<string, unknown> {
  return {
    month: ym, station,
    "avg weekday": w, "avg weekend": w / 2, "avg sat": 0.6 * w, "avg sun": 0.4 * w, "avg holiday": w / 5,
    "total weekday": 20 * w, "total weekend": 4.5 * w, "total sat": 2.4 * w, "total sun": 2 * w, "total holiday": w / 5,
  }
}

const both = (ym: string, grove: number, hoboken: number) => [allRow(ym, "Grove Street", grove), allRow(ym, "Hoboken", hoboken)]
/** Sep 2019 peaks; Nov 2026 is the last month; 2023 has rows, all zero. */
const ALL_RAW = [
  ...both("2019-09", 40000, 20000), ...both("2019-11", 20000, 10000),
  ...both("2023-01", 0, 0),
  ...both("2024-11", 10000, 10000),
  ...both("2025-11", 16000, 8000), ...both("2025-12", 10000, 10000),
  ...both("2026-11", 20000, 10000),
]
const ROWS: MonthlyRow[] = monthlyRows(ALL_RAW)
const WSU = ["weekday", "saturday", "sunday"]
/** Jan–Dec, with `vs` at the (1-based) months given, `null` (no data) at the rest. */
const months = (vs: Record<number, number>) => Array.from({ length: 12 }, (_, i) => vs[i + 1] ?? null)

describe("monthlyRows", () => {
  it("splits the month, and reads each metric × day-type column", () => {
    expect(ROWS[0]).toEqual({
      station: "Grove Street", year: 2019, cal_month: 9,
      avg_weekday: 40000, avg_weekend: 20000, avg_saturday: 24000, avg_sunday: 16000, avg_holiday: 8000,
      total_weekday: 800000, total_weekend: 180000, total_saturday: 96000, total_sunday: 80000, total_holiday: 8000,
    })
  })
})

describe("monthlySeries", () => {
  it("a series per year with data, each month summed over stations and day-type columns (weekend as one)", () => {
    const series = monthlySeries(ROWS, { stations: [], dayTypes: WSU, metric: "avg" })
    // Weekday + weekend averages: 1.5 w per station. 2023's zeros drop out, but still count toward the color ramp.
    expect(series).toEqual([
      { year: 2019, name: "2019", color: yearColor(2019, 2019, 2026, true), y: months({ 9: 90000, 11: 45000 }) },
      { year: 2024, name: "2024", color: yearColor(2024, 2019, 2026, true), y: months({ 11: 30000 }) },
      { year: 2025, name: "2025", color: yearColor(2025, 2019, 2026, true), y: months({ 11: 36000, 12: 30000 }) },
      { year: 2026, name: "2026", color: yearColor(2026, 2019, 2026, true), y: months({ 11: 45000 }) },
    ])
  })

  it("narrows to stations; totals sum the day types' columns (Saturday and Sunday apart without the other)", () => {
    const series = monthlySeries(ROWS, { stations: ["Grove Street"], dayTypes: ["weekday", "saturday"], metric: "total" })
    // 20 w + 2.4 w.
    expect(series.map(s => [s.name, s.y[10]])).toEqual([["2019", 448000], ["2024", 224000], ["2025", 358400], ["2026", 448000]])
  })
})

describe("monthlyTitle / monthlyDayTypesLabel", () => {
  it("names the metric, and what's summed (and the one column left out)", () => {
    expect([monthlyTitle("avg"), monthlyTitle("total")]).toEqual(["Avg daily rides by month", "Rides by month"])
    expect([
      monthlyDayTypesLabel(WSU),
      monthlyDayTypesLabel(["weekday", "saturday", "sunday", "holiday"]),
      monthlyDayTypesLabel(["weekday"]),
      monthlyDayTypesLabel(["weekday", "saturday", "holiday"]),
    ]).toEqual([
      "Weekday + Weekend (excl. holiday)",
      "",
      "Weekday",
      "Weekday + Saturday + Holiday (excl. sunday)",
    ])
  })
})

describe("monthMeans", () => {
  it("each month's mean over the years but 2020–21, missing values left out; null where none has one", () => {
    const year = (name: string, jan: number | null, feb: number | null) => ({ name, y: [jan, feb, ...Array(10).fill(null)] })
    expect(monthMeans([
      year("2019", 100, 80),
      year("2020", 10, 10),
      year("2021", 40, 40),
      year("2025", 60, null),
    ])).toEqual([80, 80, ...Array(10).fill(null)])
    expect(monthMeans([year("2020", 10, 10)])).toEqual(Array(12).fill(null))
  })
})
