import { type Gradient, type Ramp, minContrast } from "tk-gradient/core"
import { describe, expect, it } from "vitest"
import { YEAR_PRESETS, YEAR_SHADES, yearColors, yearFloor, yearRampParam } from "./year-color"

const YEARS = Array.from({ length: 15 }, (_, i) => 2012 + i)
const ends = (ramp: Ramp, dark: boolean) => [2012, 2019, 2026].map(yearColors(ramp, 2012, 2026, dark))

describe("yearColors", () => {
  it("shades (the default): newer years lighter in dark mode, darker in light mode, halfway between at the middle", () => {
    expect(YEAR_SHADES).toEqual(["#5b63b0", "#8189d6"])
    expect(ends("shades", true)).toEqual(["#5b63b0", "#6e76c3", "#8189d6"])
    expect(ends("shades", false)).toEqual(["#8189d6", "#6e76c3", "#5b63b0"])
  })

  it("hues: Inferno's crimsons to oranges, in either theme; a reversed preset runs the other way", () => {
    expect(ends("hues", true)).toEqual(["#bc3754", "#d54b42", "#e8652e"])
    expect(ends("hues", false)).toEqual(["#bc3754", "#d54b42", "#e8652e"])
    expect(ends("hues_r", true)).toEqual(["#e8652e", "#d54b42", "#bc3754"])
  })

  it("path's presets clear both floors in both themes, every year; tk's whole ramps don't", () => {
    const lowest = (ramp: string, dark: boolean) => {
      const color = yearColors(ramp, 2012, 2026, dark)
      return yearFloor(dark).map(f => Math.min(...YEARS.map(y => minContrast({ stops: [[0, color(y)]] }, [f.color], 1))) >= f.ratio)
    }
    expect(["shades", "hues", "viridis"].flatMap(r => [true, false].map(dark => lowest(r, dark)))).toEqual([
      [true, true], [true, true],
      [true, true], [true, true],
      [false, false], [false, false],
    ])
  })

  it("edited stops are at years, and stay put in either theme", () => {
    const ramp: Gradient = { stops: [[2012, "#000000"], [2026, "#ffffff"]] }
    expect(ends(ramp, true)).toEqual(ends(ramp, false))
    expect(ends(ramp, true)).toEqual(["#000000", "#636363", "#ffffff"])
  })

  it("one year: the ramp's older end", () => {
    expect(yearColors("shades", 2026, 2026, true)(2026)).toBe("#5b63b0")
  })

  it("offers path's presets, then tk's", () => {
    expect(Object.keys(YEAR_PRESETS)).toEqual(["shades", "hues", "viridis", "inferno", "magma", "cividis", "greys"])
  })
})

describe("yearRampParam (`?mv`)", () => {
  it("the default is absent; a preset is its name; edited stops are `year hex …`; a bare `?mv` (the old Hues toggle) is hues", () => {
    const ramps: Ramp[] = ["shades", "hues", "viridis_r", { stops: [[2012, "#5b63b0"], [2026, "#8189d6"]] }]
    expect(ramps.map(yearRampParam.encode))
      .toEqual([undefined, "hues", "viridis_r", "2012 5b63b0 2026 8189d6"])
    expect([undefined, "", "hues", "viridis_r", "2012 5b63b0 2026 8189d6", "nope"].map(yearRampParam.decode)).toEqual([
      "shades", "hues", "hues", "viridis_r", { stops: [[2012, "#5b63b0"], [2026, "#8189d6"]] }, "shades",
    ])
  })
})
