import { modeParam, resolveMode } from "pltly/core"
import { describe, expect, it } from "vitest"
import {
  defaultOrder, displayOrder, fromB64, fromPermIndex, fullOrder, inOrder, orderParam, permIndex, reorder, toB64,
  traceOrder,
} from "./series-order"

const ABC = ["a", "b", "c"]

describe("permutations", () => {
  it("index every permutation, lexicographically, and back", () => {
    const perms = [0, 1, 2, 3, 4, 5].map(i => fromPermIndex(i, ABC))
    expect(perms).toEqual([
      ["a", "b", "c"], ["a", "c", "b"], ["b", "a", "c"], ["b", "c", "a"], ["c", "a", "b"], ["c", "b", "a"],
    ])
    expect(perms.map(p => permIndex(p!, ABC))).toEqual([0, 1, 2, 3, 4, 5])
    expect(fromPermIndex(6, ABC)).toBe(null)
  })

  it("round-trip 13 stations' orders exactly", () => {
    const stations = Array.from({ length: 13 }, (_, i) => `s${i}`)
    const reversed = [...stations].reverse()
    // 13! − 1: the last permutation.
    expect(permIndex(reversed, stations)).toBe(6227020799)
    expect(fromPermIndex(6227020799, stations)).toEqual(reversed)
    expect(fromPermIndex(6227020800, stations)).toBe(null)
  })

  it("reject a non-permutation", () => {
    expect(() => permIndex(["a", "a", "b"], ABC)).toThrow("isn't a permutation")
  })
})

describe("base 64", () => {
  it("encode digits first, and back", () => {
    expect([0, 9, 10, 63, 64, 6227020799].map(toB64)).toEqual(["0", "9", "A", "_", "10", "5pACl_"])
    expect(["0", "9", "A", "_", "10", "5pACl_", "", "a.b"].map(fromB64)).toEqual([0, 9, 10, 63, 64, 6227020799, null, null])
  })
})

describe("params", () => {
  it("mode: codes, absent = null", () => {
    expect([modeParam.encode("lines"), modeParam.encode("stack"), modeParam.encode("group"), modeParam.encode(null)]).toEqual(["l", "s", "g", undefined])
    expect(["l", "s", "g", "x", undefined].map(modeParam.decode)).toEqual(["lines", "stack", "group", null, null])
  })

  it("mode: a view's disallowed mode falls back to its default", () => {
    expect([resolveMode("lines", ["stack", "lines"]), resolveMode("group", ["stack", "lines"]), resolveMode(null, ["group", "lines"])])
      .toEqual(["lines", "stack", "group"])
  })

  it("order: kind code, then the permutation's index", () => {
    const param = orderParam({ x: ABC, r: ["Entries", "Exits"] })
    expect(param.encode({ kind: "x", order: ["c", "a", "b"] })).toBe("x4")
    expect(param.encode({ kind: "r", order: ["Exits", "Entries"] })).toBe("r1")
    expect(param.encode(null)).toBe(undefined)
    expect(["x4", "r1", "x6", "q0", "x", "x!", undefined].map(param.decode)).toEqual([
      { kind: "x", order: ["c", "a", "b"] }, { kind: "r", order: ["Exits", "Entries"] }, null, null, null, null, null,
    ])
  })
})

describe("order", () => {
  const series = [
    { name: "a", y: [1, 1, 10] },
    { name: "b", y: [5, 5, 4] },
    { name: "c", y: [2, 2, 2] },
  ]

  it("default: stacks largest at the bottom; lines largest on top; groups as given", () => {
    expect(defaultOrder(series, "stack")).toEqual(["c", "a", "b"])
    expect(defaultOrder(series, "lines")).toEqual(["b", "a", "c"])
    expect(defaultOrder(series, "lines", { rank: "last" })).toEqual(["a", "b", "c"])
    expect(defaultOrder(series, "group")).toEqual(["a", "b", "c"])
  })

  it("display: the custom order's, filtered to the view's series; else the default", () => {
    expect(displayOrder(["a", "c"], ["c", "b", "a"], ["a", "c"])).toEqual(["c", "a"])
    expect(displayOrder(["a", "c", "d"], ["c", "b", "a"], ["a", "c", "d"])).toEqual(["c", "a", "d"])
    expect(displayOrder(["a", "c"], null, ["a", "c"])).toEqual(["a", "c"])
  })

  it("reorder: dragged series swap among their slots; hidden ones stay put", () => {
    expect(reorder(["a", "b", "c", "d"], ["c", "a"])).toEqual(["c", "b", "a", "d"])
    expect(fullOrder(null, ["c", "a"], ["a", "b", "c", "d"])).toEqual(["c", "a", "b", "d"])
    expect(fullOrder(["d", "c", "b", "a"], ["c", "a"], ["a", "b", "c", "d"])).toEqual(["d", "c", "b", "a"])
  })

  it("traces: stacks and lines reversed under a reversed legend; groups as displayed", () => {
    expect(traceOrder(["c", "a", "b"], "stack")).toEqual({ names: ["b", "a", "c"], legend: "reversed" })
    expect(traceOrder(["c", "a", "b"], "lines")).toEqual({ names: ["b", "a", "c"], legend: "reversed" })
    expect(traceOrder(["c", "a", "b"], "group")).toEqual({ names: ["c", "a", "b"], legend: "normal" })
    expect(inOrder(series, ["c", "x", "a"]).map(s => s.name)).toEqual(["c", "a"])
  })
})
