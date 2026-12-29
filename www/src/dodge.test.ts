import { describe, expect, it } from "vitest"
import { type Body, dodge, overlaps } from "./dodge"

const { hypot, max, min } = Math

/** Five labeled stations 8px apart, as Manhattan's are on a phone */
const row = (): Body[] =>
  [12, 9, 14, 16, 24].map((r, i) => ({ x: 100 + 8 * i, y: 100 - 6 * i, r, label: { w: 60, h: 14, gap: 4 } }))

/** Each anchor's `dot` (a square, `d` each way) that a marker covers: `i>j` where marker `i`'s circle or label covers
 *  `j`'s dot, and `i>i` where its label covers its own (its circle may) */
function covered(bodies: Body[], offsets: [number, number][], d: number): string[] {
  const out: string[] = []
  bodies.forEach((bj, j) => {
    const dot = { x0: bj.x - d, y0: bj.y - d, x1: bj.x + d, y1: bj.y + d }
    bodies.forEach((bi, i) => {
      const [cx, cy] = [bi.x + offsets[i]![0], bi.y + offsets[i]![1]]
      const circle = hypot(cx - min(max(cx, dot.x0), dot.x1), cy - min(max(cy, dot.y0), dot.y1)) < bi.r
      const l = bi.label!
      const [lx0, ly0] = [cx - l.w / 2, cy + bi.r + l.gap]
      const label = min(lx0 + l.w, dot.x1) > max(lx0, dot.x0) && min(ly0 + l.h, dot.y1) > max(ly0, dot.y0)
      if ((i !== j && circle) || label) out.push(`${i}>${j}`)
    })
  })
  return out
}

describe("dodge", () => {
  it("leaves markers that don't touch where they are", () => {
    expect(dodge([{ x: 0, y: 0, r: 10 }, { x: 100, y: 0, r: 10 }])).toEqual([[0, 0], [0, 0]])
  })

  it("moves two equal circles apart along the line between them, each half the overlap, `pad` apart", () => {
    // 10 apart, 42 needed (20 + 20 + 2): each moves 16
    expect(dodge([{ x: 0, y: 0, r: 20 }, { x: 10, y: 0, r: 20 }])).toEqual([[-16, 0], [16, 0]])
  })

  it("moves the smaller circle more, by the other's share of their area", () => {
    // 20 apart, 40 needed: radii 30 and 10 (areas 9:1), so the small one takes 9/10 of the 20
    expect(dodge([{ x: 0, y: 0, r: 30 }, { x: 20, y: 0, r: 10 }], { pad: 0 })).toEqual([[-2, 0], [18, 0]])
  })

  it("moves a circle off the label under another", () => {
    // B's top (y 20) is 2 into A's label (y 12 to 22): each moves 1
    const label = { w: 40, h: 10, gap: 2 }
    expect(dodge([{ x: 0, y: 0, r: 10, label }, { x: 0, y: 30, r: 10, label }], { pad: 0 })).toEqual([[0, -1], [0, 1]])
  })

  it("moves a circle out of an obstacle, which stays", () => {
    // The obstacle starts at x 5: the circle's right edge stops 2 short of it
    expect(dodge([{ x: 0, y: 0, r: 10 }], { obstacles: [{ x0: 5, y0: -50, x1: 100, y1: 50 }] })).toEqual([[-7, 0]])
  })

  it("with `dots`, moves a marker off another's anchor, which needn't move itself", () => {
    // A's circle (to x 10) is clear of B's (from 11.5), but covers B's anchor at 12: with 3px dots, A moves until it's
    // 1 clear of B's dot (from x 9), and B, whose circle covers nothing, doesn't move
    const bodies = [{ x: 0, y: 0, r: 10 }, { x: 12, y: 0, r: 0.5 }]
    expect(dodge(bodies, { pad: 0 })).toEqual([[0, 0], [0, 0]])
    expect(dodge(bodies, { pad: 0, dots: 3 })).toEqual([[-2, 0], [0, 0]])
  })

  it("with `dots`, leaves each anchor's dot uncovered, but by its own circle, in a tight row", () => {
    const bodies = row()
    const offsets = dodge(bodies, { bounds: { x0: 0, y0: 0, x1: 300, y1: 400 }, dots: 4 })
    expect(covered(bodies, offsets, 4)).toEqual([])
    expect(overlaps(bodies, offsets)).toEqual(false)
  })

  it("keeps circles and labels inside the bounds", () => {
    const bounds = { x0: 0, y0: 0, x1: 100, y1: 100 }
    expect(dodge([{ x: 5, y: 50, r: 10 }], { bounds })).toEqual([[5, 0]])
    // The label's 30 below the center (10 + 4 + 16): the center stops at y 70
    expect(dodge([{ x: 50, y: 95, r: 10, label: { w: 20, h: 16, gap: 4 } }], { bounds })).toEqual([[0, -25]])
  })

  it("separates circles on one point, `pad` apart", () => {
    // Each offset rounds to tenths, so the distance between them is 22 to within that
    const [[ax, ay], [bx, by]] = dodge([{ x: 0, y: 0, r: 10 }, { x: 0, y: 0, r: 10 }])
    expect(Math.round(hypot(ax! - bx!, ay! - by!))).toEqual(22)
  })

  it("clears a tight row of labeled circles, moving none of them far", () => {
    // Five stations 8px apart, as Manhattan's are on a phone. Pushing each piece out on its own stalled here: a circle
    // above another's label, with its own label below that one, was pushed up and down at once
    const bodies = row()
    const offsets = dodge(bodies, { bounds: { x0: 0, y0: 0, x1: 300, y1: 400 } })
    expect(overlaps(bodies, offsets)).toEqual(false)
    expect(max(...offsets.map(([x, y]) => hypot(x, y))) < 120).toEqual(true)
  })
})

describe("overlaps", () => {
  const label = { w: 40, h: 10, gap: 2 }
  it("is whether any circle or label covers another's, past `slack`", () => {
    expect(overlaps([{ x: 0, y: 0, r: 10 }, { x: 21, y: 0, r: 10 }], [[0, 0], [0, 0]])).toEqual(false)
    expect(overlaps([{ x: 0, y: 0, r: 10 }, { x: 19, y: 0, r: 10 }], [[0, 0], [0, 0]])).toEqual(true)
    expect(overlaps([{ x: 0, y: 0, r: 10 }, { x: 19, y: 0, r: 10 }], [[0, 0], [2, 0]])).toEqual(false)
    expect(overlaps([{ x: 0, y: 0, r: 10, label }, { x: 0, y: 30, r: 10 }], [[0, 0], [0, 0]])).toEqual(true)
    expect(overlaps([{ x: 0, y: 0, r: 5, label }, { x: 30, y: 0, r: 5, label }], [[0, 0], [0, 0]])).toEqual(true)
  })
})
