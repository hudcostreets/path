import { describe, expect, it } from "vitest"
import { defaultYmRange } from "./ymRange"

describe("defaultYmRange", () => {
  it("is the data's last five years, or all of it", () => {
    expect([
      defaultYmRange(["2017-01", "2026-11"]),
      defaultYmRange(["2017-01", "2026-12"]),
      defaultYmRange(["2023-03", "2026-11"]),
    ]).toEqual([["2021-12", "2026-11"], ["2022-01", "2026-12"], ["2023-03", "2026-11"]])
  })
})
