import { describe, expect, it } from "vitest"
import { STATIONS, stationSubtitle } from "./stations"

describe("stationSubtitle", () => {
  it("nothing for all stations (or none: unfiltered); a lone station's name; else their abbreviations", () => {
    expect([
      stationSubtitle([]),
      stationSubtitle([...STATIONS]),
      stationSubtitle(["Grove Street"]),
      stationSubtitle(["Grove Street", "Christopher Street", "WTC"]),
    ]).toEqual(["", "", "Grove Street", "GRO, CHR, WTC"])
  })
})
