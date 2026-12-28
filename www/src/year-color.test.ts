import { describe, expect, it } from "vitest"
import { YEAR_SHADES, yearColor } from "./year-color"

const years = (dark: boolean, hues?: boolean) => [2012, 2019, 2026].map(y => yearColor(y, 2012, 2026, dark, hues))

describe("yearColor", () => {
  it("by default, shades of one hue: newer years lighter in dark mode, darker in light mode, halfway between at the middle", () => {
    expect(YEAR_SHADES).toEqual(["#5b63b0", "#8189d6"])
    expect(years(true)).toEqual(["#5b63b0", "#6e76c3", "#8189d6"])
    expect(years(false)).toEqual(["#8189d6", "#6e76c3", "#5b63b0"])
  })

  it("with `hues`, Inferno: dark mode past the deep purples, light mode its reds and oranges", () => {
    expect(years(true, true)).toEqual(["#b73a51", "#f48f16", "#fcffa4"])
    expect(years(false, true)).toEqual(["#b43853", "#d74d3e", "#e97327"])
  })

  it("one year: the older end", () => {
    expect(yearColor(2026, 2026, 2026, true)).toBe("#5b63b0")
  })
})
