import { describe, expect, it } from "vitest"
import { processRides, ridesRows } from "./rides-view"
import { BASELINE_LABEL, RANK_TITLE, RECOVERY_SUBTITLE, RECOVERY_TITLE, dayTypeText, rankSubtitle, stationRanks, stationRidesSubtitle, stationRidesTitle } from "./station-view"

/** Total weekday rides `w`, Saturday's and Sunday's a tenth each, a holiday's a twentieth. */
function allRow(ym: string, station: string, w: number): Record<string, unknown> {
  return {
    month: ym, station,
    "total weekday": w, "total weekend": w / 5, "total sat": w / 10, "total sun": w / 10, "total holiday": w / 20,
  }
}

/** Grove Street climbs past WTC (1500 a month) in Jun 2019, and ties it in May; Hoboken trails. */
const RAW = Array.from({ length: 8 }, (_, i) => {
  const ym = `2019-${String(i + 1).padStart(2, "0")}`
  return [allRow(ym, "Grove Street", 1000 + 100 * i), allRow(ym, "WTC", 1500), allRow(ym, "Hoboken", 500)]
}).flat()
const DATA = processRides(ridesRows(RAW))

describe("stationRanks", () => {
  it("each month's rank by total rides (ties share the higher rank), and the rides", () => {
    const grove = stationRanks(DATA, "Grove Street", ["weekday", "saturday", "sunday"])!
    expect(grove.ranks).toEqual([2, 2, 2, 2, 2, 1, 1, 1])
    // Weekday + weekend: 1.2 w.
    expect(grove.rides.slice(0, 2)).toEqual([1200, 1320])
    expect(grove.months.map(m => m.getMonth())).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(stationRanks(DATA, "Hoboken", ["holiday"])!.ranks).toEqual([3, 3, 3, 3, 3, 3, 3, 3])
    expect(stationRanks(DATA, "Newark", ["weekday"])).toBe(null)
  })
})

describe("titles", () => {
  it("the recovery, rides and rank plots' titles and subtitles", () => {
    expect([BASELINE_LABEL, RECOVERY_TITLE, RECOVERY_SUBTITLE, RANK_TITLE]).toEqual([
      "2017–19",
      "Ridership vs. 2017–19",
      "Avg daily rides vs. the same calendar month's 2017–19 average, by day type",
      "Rank among 13 stations",
    ])
    expect([stationRidesTitle("avg"), stationRidesTitle("total")]).toEqual(["Avg rides per day", "Monthly rides"])
    expect([
      stationRidesSubtitle("lines", ["weekday"]),
      stationRidesSubtitle("stack", ["weekday", "saturday", "sunday"]),
      rankSubtitle(["weekday", "saturday", "sunday", "holiday"]),
      dayTypeText(["weekday", "saturday", "holiday"]),
    ]).toEqual([
      "By day type",
      "By day type, with 12-month rolling average (Weekday + Weekend)",
      "By monthly rides (all days); #1 = busiest",
      "Weekday + Saturday + Holiday",
    ])
  })
})
