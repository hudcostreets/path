import { describe, expect, it } from "vitest"
import { computeBaselines } from "./baselines"
import { dayTypeColors } from "./day-type-colors"
import {
  type RidesModelParams,
  baselineLabel,
  baselineYearsParam,
  countMetric,
  dataRanges,
  metricParam,
  processRides,
  ridesModel,
  ridesRows,
  ridesTitle,
} from "./rides-view"
import { STATION_COLORS } from "./stations"

/** `all.pqt`'s row: weekday average `w`; a weekend day's half that (Saturday 0.6 w, Sunday 0.4 w); a holiday's a fifth.
 *  Totals: 20 weekdays, 9 weekend days (4 Saturdays, 5 Sundays), a holiday. */
function allRow(ym: string, station: string, w: number): Record<string, unknown> {
  return {
    month: ym, station,
    "avg weekday": w, "avg weekend": w / 2, "avg sat": 0.6 * w, "avg sun": 0.4 * w, "avg holiday": w / 5,
    "total weekday": 20 * w, "total weekend": 4.5 * w, "total sat": 2.4 * w, "total sun": 2 * w, "total holiday": w / 5,
  }
}

/** Jan 2019 – Feb 2020: Grove Street grows (1000, 1100, …, 2300), WTC and Hoboken hold at 1500 and 500. */
const YMS = Array.from({ length: 14 }, (_, i) => `${2019 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, "0")}`)
const RAW = YMS.flatMap((ym, i) => [allRow(ym, "Hoboken", 500), allRow(ym, "Grove Street", 1000 + 100 * i), allRow(ym, "WTC", 1500)])
const DATA = processRides(ridesRows(RAW))
/** 2019 is the only baseline year the data has. */
const BASELINES = computeBaselines(DATA.stations, 3, [])
const WSU = ["weekday", "saturday", "sunday"]

const params = (p: Partial<RidesModelParams>): RidesModelParams => ({
  metric: "avg", groupBy: "station", dayTypes: WSU, stations: [], timeRange: "all", view: {}, ...p,
})
const model = (p: Partial<RidesModelParams>) => ridesModel(DATA, BASELINES, params(p))
const ys = (m: ReturnType<typeof model>) => m.series.map(s => [s.name, s.y.slice(-2)])

describe("metricParam / countMetric", () => {
  it("decodes `?m=`; the plots offering avg and total read its percent of 2019 as avg", () => {
    const decoded = [undefined, "a", "t", "p", "x"].map(metricParam.decode)
    expect(decoded).toEqual(["avg", "avg", "total", "pct2019", "avg"])
    expect(decoded.map(countMetric)).toEqual(["avg", "avg", "total", "avg", "avg"])
    expect([metricParam.encode("avg"), metricParam.encode("total"), metricParam.encode("pct2019")]).toEqual([undefined, "t", "p"])
  })
})

describe("baselineYearsParam / baselineLabel", () => {
  it("1–8 years ending 2019, default 3", () => {
    expect([undefined, "1", "8", "9", "x"].map(baselineYearsParam.decode)).toEqual([3, 1, 8, 3, 3])
    expect([baselineYearsParam.encode(3), baselineYearsParam.encode(5)]).toEqual([undefined, "5"])
    expect([1, 3].map(baselineLabel)).toEqual(["2019", "2017–19"])
  })
})

describe("processRides / dataRanges", () => {
  it("per-station series by month, the system's sums, and 2020's first month", () => {
    expect([...DATA.stations.keys()]).toEqual(["Grove Street", "Hoboken", "WTC"])
    expect(DATA.aggregate.months.map(m => [m.getFullYear(), m.getMonth()])).toEqual(YMS.map(ym => [+ym.slice(0, 4), +ym.slice(5) - 1]))
    expect(DATA.aggregate.avg_weekday.slice(0, 2)).toEqual([3000, 3100])
    expect(DATA.firstPostBaselineIdx).toBe(12)
    expect(dataRanges(DATA.aggregate.months)).toEqual({ allTimeRange: ["2011-12-17", "2020-03-17"], recentRange: ["2019-12-17", "2020-03-17"] })
  })
})

describe("ridesModel", () => {
  it("by station, avg: lines (weekday + weekend averages), ranked by their last values; the filter hides the rest", () => {
    const m = model({ stations: ["Grove Street", "Hoboken"] })
    // 1.5 w: Grove Street's last two months 2200 and 2300.
    expect(ys(m)).toEqual([["WTC", [2250, 2250]], ["Grove Street", [3300, 3450]], ["Hoboken", [750, 750]]])
    expect(m.series.map(s => [s.name, s.color, s.visible])).toEqual([
      ["WTC", STATION_COLORS["WTC"], false],
      ["Grove Street", STATION_COLORS["Grove Street"], true],
      ["Hoboken", STATION_COLORS["Hoboken"], true],
    ])
    expect([m.mode, m.display, m.traces.map(s => s.name), m.legend]).toEqual([
      "lines", ["Grove Street", "WTC", "Hoboken"], ["Hoboken", "WTC", "Grove Street"], "reversed",
    ])
    expect([m.range, m.avg, m.months.length]).toEqual([["2011-12-17", "2020-03-17"], null, 14])
  })

  it("by station, totals: stacked, largest at the bottom, with the shown stations' 12-month average", () => {
    const m = model({ metric: "total", stations: ["Grove Street", "Hoboken"] })
    expect([m.mode, m.display]).toEqual(["stack", ["Hoboken", "WTC", "Grove Street"]])
    // 24.5 w a month (weekday + weekend totals): Grove Street's mean w over Jan–Dec 2019 is 1550, Feb 2019 – Jan 2020's
    // 1650; Hoboken's 500.
    expect(m.avg!.slice(10)).toEqual([null, 24.5 * 2050, 24.5 * 2150, 24.5 * 2250])
  })

  it("by station, recovery: each station's total vs. its calendar month's baseline, from Jan 2020", () => {
    const m = model({ metric: "pct2019", timeRange: "all" })
    expect(m.months.map(d => d.getMonth())).toEqual([0, 1])
    expect(ys(m)).toEqual([["WTC", [1, 1]], ["Grove Street", [2200 / 1000, 2300 / 1100]], ["Hoboken", [1, 1]]])
    expect([m.mode, m.range]).toEqual(["lines", null])
  })

  it("by day type: the selected stations' sums; Weekend merged, or apart (`splitWeekend`); dark mode's colors", () => {
    const c = dayTypeColors(true)
    const merged = model({ groupBy: "daytype", stations: ["Grove Street", "Hoboken"] })
    expect(merged.series.map(s => [s.name, s.color, s.y.slice(-1)])).toEqual([
      ["Weekday", c.weekday, [2800]],
      ["Weekend", c.weekend, [1400]],
    ])
    const split = model({ groupBy: "daytype", stations: ["Grove Street", "Hoboken"], view: { splitWeekend: true }, dayTypes: [...WSU, "holiday"] })
    expect(split.series.map(s => [s.name, s.color, s.y.slice(-1)])).toEqual([
      ["Weekday", c.weekday, [2800]],
      ["Saturday", c.saturday, [1680]],
      ["Sunday", c.sunday, [1120]],
      ["Holiday", c.holiday, [560]],
    ])
  })

  it("by day type, totals: stacked by default, with the 12-month average; lines on request, in a custom order", () => {
    const stack = model({ groupBy: "daytype", metric: "total", timeRange: "recent" })
    expect([stack.mode, stack.display, stack.range]).toEqual(["stack", ["Weekend", "Weekday"], ["2019-12-17", "2020-03-17"]])
    // All three stations: w sums to 3000 + 100 i; 24.5 of it a month.
    expect(stack.avg!.slice(11)).toEqual([24.5 * 3550, 24.5 * 3650, 24.5 * 3750])
    const lines = model({ groupBy: "daytype", metric: "total", view: { mode: "lines", order: { kind: "d", order: ["Weekend", "Weekday", "Saturday", "Sunday", "Holiday"] } } })
    expect([lines.mode, lines.display, lines.avg]).toEqual(["lines", ["Weekend", "Weekday"], null])
  })

  it("by day type, recovery: the selected stations' averages vs. their summed baselines", () => {
    const m = model({ groupBy: "daytype", metric: "pct2019", stations: ["Grove Street", "Hoboken"] })
    expect(ys(m)).toEqual([["Weekday", [2700 / 1500, 2800 / 1600]], ["Weekend", [1350 / 750, 1400 / 800]]])
  })
})

describe("ridesTitle", () => {
  it("names the metric (and the baseline's years) and the grouping", () => {
    expect([
      ridesTitle({ metric: "avg", groupBy: "station", baselineYears: 3 }),
      ridesTitle({ metric: "total", groupBy: "daytype", baselineYears: 3 }),
      ridesTitle({ metric: "pct2019", groupBy: "daytype", baselineYears: 3 }),
      ridesTitle({ metric: "pct2019", groupBy: "station", baselineYears: 1 }),
    ]).toEqual([
      "Avg PATH rides per day by station",
      "Monthly PATH ridership by day type",
      "PATH ridership (% of 2017–19 avg) by day type",
      "PATH ridership (% of 2019 avg) by station",
    ])
  })
})
