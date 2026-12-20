import { describe, expect, it } from "vitest"
import { type EvePayload, dayCountsInRange, eveAgg, eveAxis, eveDaysLabel, evePayload, eveRatio, eveStationFilter, eveTickLabel } from "./eve-view"

/** `entries_vs_exits.pqt`'s row: weekday averages `e` entries and `x` exits; Saturday half those, Sunday a quarter,
 *  holidays a tenth. Each month has 20 weekdays, 4 Saturdays, 5 Sundays and a holiday. */
function raw(ym: string, station: string, e: number, x: number): Record<string, unknown> {
  return {
    ym, station,
    weekday_days: 20, saturday_days: 4, sunday_days: 5, holiday_days: 1,
    weekday_entries: e, saturday_entries: e / 2, sunday_entries: e / 4, holiday_entries: e / 10,
    weekday_exits: x, saturday_exits: x / 2, sunday_exits: x / 4, holiday_exits: x / 10,
  }
}

const month = (ym: string, k = 1) => [
  raw(ym, "Grove Street", 1000 * k, 1200 * k),
  raw(ym, "Christopher St.", 100 * k, 50 * k),
  raw(ym, "WTC", 3000 * k, 4000 * k),
]
/** Jun 2021's outliers show if it leaks into a range that starts in Dec 2021. */
const EVE_RAW = [...month("2026-11"), ...month("2021-06", 1000), ...month("2021-12")]
const DATA: EvePayload = evePayload(EVE_RAW)
const WSU = ["weekday", "saturday", "sunday"]
const ALL = { from: "2021-12", to: "2026-11" }

describe("evePayload", () => {
  it("nests rows by month, its day counts and each station's averages per day type; months sorted", () => {
    expect(DATA.all_yms).toEqual(["2021-06", "2021-12", "2026-11"])
    expect(DATA.months["2021-12"].days).toEqual({ weekday: 20, saturday: 4, sunday: 5, holiday: 1 })
    expect(DATA.months["2021-12"].stations[0]).toEqual({
      name: "Grove Street",
      by_day_type: {
        weekday: { avg_entries: 1000, avg_exits: 1200 },
        saturday: { avg_entries: 500, avg_exits: 600 },
        sunday: { avg_entries: 250, avg_exits: 300 },
        holiday: { avg_entries: 100, avg_exits: 120 },
      },
    })
  })
})

describe("eveAgg", () => {
  it("totals each station's average × days over the range's months and day types, busiest first", () => {
    // Per month: 20 × e + 4 × e/2 + 5 × e/4 = 23.25 e; two months in range.
    expect(eveAgg(DATA, { stations: [], dayTypes: WSU, ...ALL })).toEqual({
      stations: [
        { name: "WTC", entries: 139500, exits: 186000 },
        { name: "Grove Street", entries: 46500, exits: 55800 },
        { name: "Christopher St.", entries: 4650, exits: 2325 },
      ],
      sysEntries: 190650,
      sysExits: 244125,
      totalDays: { weekday: 40, saturday: 8, sunday: 10, holiday: 0 },
      selectedYms: ["2021-12", "2026-11"],
    })
  })

  it("narrows to a strict subset of stations (canonical names → the data's), and the system to them", () => {
    const agg = eveAgg(DATA, { stations: ["Christopher Street", "Grove Street"], dayTypes: ["weekday", "holiday"], from: "2026-11", to: "2026-11" })
    // 20 × e + 1 × e/10 = 20.1 e.
    expect([agg.stations, agg.sysEntries, agg.sysExits, agg.totalDays]).toEqual([
      [{ name: "Grove Street", entries: 20100, exits: 24120 }, { name: "Christopher St.", entries: 2010, exits: 1005 }],
      22110,
      25125,
      { weekday: 20, saturday: 0, sunday: 0, holiday: 1 },
    ])
  })
})

describe("eveStationFilter", () => {
  it("is null for no filter (none, or every station); else the data's names", () => {
    expect([
      eveStationFilter([]),
      eveStationFilter(["Christopher Street", "9th Street", "14th Street", "23rd Street", "33rd Street", "WTC", "Newark", "Harrison", "Journal Square", "Grove Street", "Exchange Place", "Newport", "Hoboken"]),
      eveStationFilter(["Christopher Street", "WTC"]),
    ]).toEqual([null, null, ["Christopher St.", "WTC"]])
  })
})

describe("eveRatio", () => {
  it("is 1 − exits/entries: positive where entries dominate; 0 without entries", () => {
    expect([eveRatio(100, 50), eveRatio(3000, 4000), eveRatio(0, 10)]).toEqual([0.5, 1 - 4 / 3, 0])
  })
})

describe("eveAxis", () => {
  it("runs ±10% past the largest bar, about 4 round ticks a side", () => {
    const { stations } = eveAgg(DATA, { stations: [], dayTypes: WSU, ...ALL })
    expect(eveAxis(stations)).toEqual({
      max: 186000 * 1.1,
      tickvals: [-200000, -150000, -100000, -50000, 0, 50000, 100000, 150000, 200000],
      ticktext: ["200k", "150k", "100k", "50k", "0", "50k", "100k", "150k", "200k"],
    })
  })

  it("labels millions without a needless decimal", () => {
    expect([18e6, 2.5e6, 350e3, 500].map(eveTickLabel)).toEqual(["18M", "2.5M", "350k", "500"])
  })
})

describe("eveDaysLabel / dayCountsInRange", () => {
  it("counts the range's days per day type", () => {
    expect(eveDaysLabel({ weekday: 40, saturday: 8, sunday: 10, holiday: 0 })).toBe("58 days (40 wkdy + 8 Sat + 10 Sun)")
    expect(dayCountsInRange(DATA, "2021-07", "2026-11")).toEqual({ weekday: 40, saturday: 8, sunday: 10, holiday: 2 })
  })
})
