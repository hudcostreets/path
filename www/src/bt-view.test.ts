import { describe, expect, it } from "vitest"
import {
  MONTHS,
  btCrossingSubtitle,
  btTypeSuffix,
  dataEnd,
  dataRangeLabel,
  ezpassRows,
  ezpassSeries,
  monthlyByYear,
  stackAvg,
  stackTotals,
  trafficRows,
  trafficSeries,
  trafficTitle,
  vs2019Series,
} from "./bt-view"

const row = (crossing: string, type: string, year: number, month: string, count: number) =>
  ({ Crossing: crossing, Type: type, Year: year, Month: month, Count: count })

/** Jan 2019 – Feb 2021: Lincoln's autos grow 10/month (1000 → 1250), its trucks hold at 100, Holland's autos and trucks
 *  at 500 and 50; the file's sums ("All Crossings", "Total Vehicles"); the rest of 2021 as zeros; out of order. */
const YMS = Array.from({ length: 26 }, (_, i) => ({ year: 2019 + Math.floor(i / 12), month: MONTHS[i % 12] }))
const RAW = [
  ...YMS.flatMap(({ year, month }, i) => [
    row("Lincoln Tunnel", "Automobiles", year, month, 1000 + 10 * i),
    row("Lincoln Tunnel", "Trucks", year, month, 100),
    row("Holland Tunnel", "Automobiles", year, month, 500),
    row("Holland Tunnel", "Trucks", year, month, 50),
    row("All Crossings", "Automobiles", year, month, 1500 + 10 * i),
    row("Lincoln Tunnel", "Total Vehicles", year, month, 1100 + 10 * i),
  ]),
  ...MONTHS.slice(2).flatMap(month => [row("Lincoln Tunnel", "Automobiles", 2021, month, 0), row("Holland Tunnel", "Trucks", 2021, month, 0)]),
].reverse()
const ROWS = trafficRows(RAW)
const ALL = { crossings: [], types: [] }
/** Each series' name, color, visibility, first and last values, and length. */
const shape = (ss: ReturnType<typeof trafficSeries>) => ss.map(s => [s.name, s.color, s.visible, s.y[0], s.y[s.y.length - 1], s.x.length])

describe("trafficRows / dataEnd / dataRangeLabel", () => {
  it("each crossing's vehicle types by month, in order, through the last month with traffic", () => {
    expect(ROWS.length).toBe(26 * 4)
    expect([...new Set(ROWS.map(r => `${r.month} ${r.year}`))]).toEqual(YMS.map(({ year, month }) => `${month} ${year}`))
    expect([...new Set(ROWS.map(r => `${r.crossing}: ${r.type}`))].sort()).toEqual([
      "Holland Tunnel: Automobiles", "Holland Tunnel: Trucks", "Lincoln Tunnel: Automobiles", "Lincoln Tunnel: Trucks",
    ])
    expect([dataEnd(ROWS), dataRangeLabel(ROWS)]).toEqual([new Date(2021, 2, 1), "2019–Feb 2021"])
  })
})

describe("trafficSeries / stackTotals / stackAvg", () => {
  it("by crossing: every crossing with data, the unselected hidden; the selected vehicle types' counts", () => {
    expect(shape(trafficSeries(ROWS, { stackBy: "crossing", ...ALL }))).toEqual([
      ["Holland", "#00cc96", true, 550, 550, 26],
      ["Lincoln", "#EF553B", true, 1100, 1350, 26],
    ])
    expect(shape(trafficSeries(ROWS, { stackBy: "crossing", crossings: ["Lincoln Tunnel"], types: ["Trucks"] }))).toEqual([
      ["Holland", "#00cc96", false, 50, 50, 26],
      ["Lincoln", "#EF553B", true, 100, 100, 26],
    ])
  })

  it("by vehicle type: the selected crossings' counts", () => {
    expect(shape(trafficSeries(ROWS, { stackBy: "vehicle", crossings: ["Holland Tunnel"], types: ["Automobiles"] }))).toEqual([
      ["Trucks", "#00cc96", false, 50, 50, 26],
      ["Autos", "#636efa", true, 500, 500, 26],
    ])
  })

  it("the visible stack's totals, and their 12-month average", () => {
    const all = trafficSeries(ROWS, { stackBy: "crossing", ...ALL })
    expect(stackTotals(all)).toEqual(YMS.map((_, i) => 1650 + 10 * i))
    const avg = stackAvg(all)
    expect([avg[10], avg[11], avg[25]]).toEqual([null, 1705, 1845])
    expect(stackTotals(trafficSeries(ROWS, { stackBy: "crossing", crossings: ["Holland Tunnel"], types: [] }))).toEqual(YMS.map(() => 550))
  })
})

describe("vs2019Series", () => {
  it("each month from 2020 on, as a share of the same month of 2019", () => {
    expect(vs2019Series(ROWS, { stackBy: "crossing", ...ALL }).map(s => [s.name, s.x[0], s.y[0], s.y[s.y.length - 1], s.x.length])).toEqual([
      ["Holland", new Date(2020, 0, 1), 1, 1, 14],
      ["Lincoln", new Date(2020, 0, 1), 1220 / 1100, 1350 / 1110, 14],
    ])
  })
})

describe("ezpassRows / ezpassSeries", () => {
  const rows = ezpassRows([
    { Crossing: "Lincoln Tunnel", Year: 2020, Month: "Annual", "E-Z Pass Percent": 85 },
    { Crossing: "Lincoln Tunnel", Year: 2019, Month: "Annual", "E-Z Pass Percent": 80 },
    { Crossing: "Lincoln Tunnel", Year: 2019, Month: "Jan", "E-Z Pass Percent": 79 },
    { Crossing: "Holland Tunnel", Year: 2019, Month: "Annual", "E-Z Pass Percent": 70 },
    { Crossing: "All Crossings", Year: 2019, Month: "Annual", "E-Z Pass Percent": 75 },
  ])
  it("each crossing's annual share, by year", () => {
    expect(ezpassSeries(rows, ["Lincoln Tunnel"])).toEqual([
      { name: "Holland", color: "#00cc96", x: [2019], y: [0.7], visible: false },
      { name: "Lincoln", color: "#EF553B", x: [2019, 2020], y: [0.8, 0.85], visible: true },
    ])
  })
})

describe("monthlyByYear", () => {
  it("each year's months (null where none), for the selected crossings and types", () => {
    expect(monthlyByYear(ROWS, [], [])).toEqual([
      { year: 2019, y: MONTHS.map((_, i) => 1650 + 10 * i) },
      { year: 2020, y: MONTHS.map((_, i) => 1770 + 10 * i) },
      { year: 2021, y: [1890, 1900, ...Array(10).fill(null)] },
    ])
    expect(monthlyByYear(ROWS, ["Holland Tunnel"], ["Trucks"])).toEqual([
      { year: 2019, y: Array(12).fill(50) },
      { year: 2020, y: Array(12).fill(50) },
      { year: 2021, y: [50, 50, ...Array(10).fill(null)] },
    ])
  })
})

describe("labels", () => {
  it("subsets' names; the traffic plot's titles", () => {
    expect([
      btCrossingSubtitle(["Lincoln Tunnel", "Holland Tunnel"]),
      btCrossingSubtitle([]),
      btTypeSuffix(["Automobiles"]),
      btTypeSuffix(["Automobiles", "Buses", "Trucks"]),
    ]).toEqual(["Lincoln, Holland", "", "Autos", ""])
    expect([
      trafficTitle("traffic", "crossing"),
      trafficTitle("vs2019", "vehicle"),
      trafficTitle("ezpass", "vehicle"),
    ]).toEqual(["Monthly traffic by crossing", "% of 2019, by vehicle type", "E-ZPass adoption by crossing"])
  })
})
