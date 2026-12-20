import { describe, expect, it } from "vitest"
import { ridesModes, ridesOrderParam, ridesReorder } from "./rides-modes"

describe("ridesModes", () => {
  it("stacks what sums (stations' averages and totals, day types' totals); draws the rest as lines", () => {
    expect([
      ridesModes("station", "avg"),
      ridesModes("station", "total"),
      ridesModes("station", "pct2019"),
      ridesModes("daytype", "avg"),
      ridesModes("daytype", "total"),
      ridesModes("daytype", "pct2019"),
    ]).toEqual([["lines", "stack"], ["stack", "lines"], ["lines"], ["lines"], ["stack", "lines"], ["lines"]])
  })
})

describe("ridesOrderParam", () => {
  it("orders stations by their legend names, and day types", () => {
    const stations = ["WTC", "Christopher St", "9th Street", "14th Street", "23rd Street", "33rd Street", "Newark", "Harrison", "Journal Square", "Grove Street", "Exchange Place", "Newport", "Hoboken"]
    // WTC moved from 6th to 1st: Lehmer code [5, 0, …], index 5 · 12! = 2395008000.
    const encoded = ridesOrderParam.encode({ kind: "s", order: stations })
    expect(encoded).toBe("s2EmEm0")
    expect(ridesOrderParam.decode(encoded)).toEqual({ kind: "s", order: stations })
    // Weekend first: Lehmer code [1, 0, 0, 0], index 4! = 24 = "O".
    expect(ridesOrderParam.decode("dO")).toEqual({ kind: "d", order: ["Weekend", "Weekday", "Saturday", "Sunday", "Holiday"] })
  })
})

describe("ridesReorder", () => {
  it("moves the dragged series among the shown ones' slots; the rest keep theirs", () => {
    // No custom order yet: the display order, then the kind's other names.
    expect(ridesReorder("daytype", null, ["Weekday", "Weekend"], ["Weekend", "Weekday"])).toEqual(
      { kind: "d", order: ["Weekend", "Weekday", "Saturday", "Sunday", "Holiday"] },
    )
    const order = { kind: "d", order: ["Holiday", "Weekend", "Sunday", "Saturday", "Weekday"] }
    expect(ridesReorder("daytype", order, ["Weekend", "Weekday"], ["Weekday", "Weekend"])).toEqual(
      { kind: "d", order: ["Holiday", "Weekday", "Sunday", "Saturday", "Weekend"] },
    )
  })

  it("starts a station drag from the station list, not a day-type order", () => {
    const shown = ["WTC", "Hoboken", "Newark"]
    const stations = ["Christopher St", "9th Street", "14th Street", "23rd Street", "33rd Street", "WTC", "Newark", "Harrison", "Journal Square", "Grove Street", "Exchange Place", "Newport", "Hoboken"]
    const order = { kind: "d", order: ["Weekend", "Weekday", "Saturday", "Sunday", "Holiday"] }
    expect(ridesReorder("station", order, shown, ["Newark", "WTC", "Hoboken"])).toEqual(
      { kind: "s", order: ["Newark", "WTC", "Hoboken", ...stations.filter(s => !shown.includes(s))] },
    )
  })
})
