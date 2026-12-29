/**
 * Moving map markers off each other: each marker is a circle (a station's pie, at its largest) with a label box under
 * it, anchored at its station's point. `dodge` finds the offsets that clear every overlap while moving each marker as
 * little as it can, smaller markers more than larger ones, inside the pane and off fixed obstacles (a control).
 */

const { abs, cos, hypot, max, min, round, sin } = Math

export type Rect = { x0: number, y0: number, x1: number, y1: number }
export type Body = {
  /** The anchor: where the marker belongs */
  x: number
  y: number
  r: number
  /** A label centered under the circle, `gap` below its bottom */
  label?: { w: number, h: number, gap: number } | undefined
}
export type Offset = [number, number]

export type DodgeOptions = {
  /** Where markers must stay, circles and labels whole */
  bounds?: Rect | undefined
  /** Rects no marker may cover, which don't move */
  obstacles?: readonly Rect[] | undefined
  /** Space kept between markers, and between a marker and an obstacle */
  pad?: number | undefined
  /** The radius of a dot on each anchor, which every other marker, and the anchor's own label, keeps clear of (0:
   *  none), so that where a marker is moved off its anchor, the dot its leader ends at shows */
  dots?: number | undefined
  iterations?: number | undefined
}

type Pos = { x: number, y: number }

/** Float noise allowed when checking that a move cleared what it was computed to clear */
const EPS = 1e-6

const plus = (a: Pos, b: Pos): Pos => ({ x: a.x + b.x, y: a.y + b.y })
const neg = (a: Pos): Pos => ({ x: -a.x, y: -a.y })
const len = (a: Pos) => hypot(a.x, a.y)

const circleBox = (c: Pos, r: number): Rect => ({ x0: c.x - r, y0: c.y - r, x1: c.x + r, y1: c.y + r })

const labelRect = (b: Body, p: Pos): Rect | null => {
  if (!b.label) return null
  const { w, h, gap } = b.label
  const y0 = p.y + b.r + gap
  return { x0: p.x - w / 2, y0, x1: p.x + w / 2, y1: y0 + h }
}

/** A marker's box: its circle's, and its label's under it. */
const bodyBox = (b: Body, p: Pos): Rect => {
  const c = circleBox(p, b.r)
  const l = labelRect(b, p)
  return l ? { x0: min(c.x0, l.x0), y0: c.y0, x1: max(c.x1, l.x1), y1: l.y1 } : c
}

const circleHitsRect = (c: Pos, r: number, rect: Rect, pad: number) =>
  hypot(c.x - min(max(c.x, rect.x0), rect.x1), c.y - min(max(c.y, rect.y0), rect.y1)) < r + pad

const rectsHit = (a: Rect, b: Rect, pad: number) =>
  min(a.x1, b.x1) - max(a.x0, b.x0) + pad > 0 && min(a.y1, b.y1) - max(a.y0, b.y0) + pad > 0

/** Whether two markers come closer than `pad` (circle or label, either's); a negative `pad` is overlap allowed. */
function hits(bi: Body, pi: Pos, bj: Body, pj: Pos, pad: number): boolean {
  if (len({ x: pi.x - pj.x, y: pi.y - pj.y }) < bi.r + bj.r + pad) return true
  const li = labelRect(bi, pi), lj = labelRect(bj, pj)
  return (lj !== null && circleHitsRect(pi, bi.r, lj, pad))
    || (li !== null && circleHitsRect(pj, bj.r, li, pad))
    || (li !== null && lj !== null && rectsHit(li, lj, pad))
}

/** A marker's overlap with a fixed rect, closer than `pad`. */
const hitsRect = (b: Body, p: Pos, rect: Rect, pad: number) => {
  const l = labelRect(b, p)
  return circleHitsRect(p, b.r, rect, pad) || (l !== null && rectsHit(l, rect, pad))
}

/** The four moves that take rect `a` (and anything inside it) `pad` clear of rect `b`: left, right, up, down. */
const exits = (a: Rect, b: Rect, pad: number): Pos[] => [
  { x: b.x0 - pad - a.x1, y: 0 },
  { x: b.x1 + pad - a.x0, y: 0 },
  { x: 0, y: b.y0 - pad - a.y1 },
  { x: 0, y: b.y1 + pad - a.y0 },
]

/** The move that takes a circle `pad` clear of a rect, straight away from its nearest point (`null` from inside). */
function radialOut(c: Pos, r: number, rect: Rect, pad: number): Pos | null {
  const dx = c.x - min(max(c.x, rect.x0), rect.x1)
  const dy = c.y - min(max(c.y, rect.y0), rect.y1)
  const d = hypot(dx, dy)
  return d > 0 ? { x: dx / d * (r + pad - d), y: dy / d * (r + pad - d) } : null
}

/**
 * The shortest move of `i` that clears `j`: the candidates are each overlapping piece's ways out (circles apart along
 * the line between them, a circle straight off a label or out past its sides, labels out past each other's), and the
 * two markers' boxes out past each other's, which always clear. Moving the pieces one at a time can stall: a circle
 * above a label whose own label is below it is pushed up and down at once.
 */
function pairMove(bi: Body, pi: Pos, bj: Body, pj: Pos, pad: number, k: number): Pos | null {
  if (!hits(bi, pi, bj, pj, pad - EPS)) return null
  const candidates: Pos[] = []
  const dx = pi.x - pj.x, dy = pi.y - pj.y, d = hypot(dx, dy)
  const over = bi.r + bj.r + pad - d
  if (over > 0) {
    // Centers on one point: a direction from the pair's index, the same every run
    const [ux, uy] = d > 1e-9 ? [dx / d, dy / d] : [cos(k * 2.399), sin(k * 2.399)]
    candidates.push({ x: ux * over, y: uy * over })
  }
  const li = labelRect(bi, pi), lj = labelRect(bj, pj)
  if (lj && circleHitsRect(pi, bi.r, lj, pad)) {
    const m = radialOut(pi, bi.r, lj, pad)
    if (m) candidates.push(m)
    candidates.push(...exits(circleBox(pi, bi.r), lj, pad))
  }
  if (li && circleHitsRect(pj, bj.r, li, pad)) {
    const m = radialOut(pj, bj.r, li, pad)
    if (m) candidates.push(neg(m))
    candidates.push(...exits(li, circleBox(pj, bj.r), pad))
  }
  if (li && lj && rectsHit(li, lj, pad)) candidates.push(...exits(li, lj, pad))
  candidates.push(...exits(bodyBox(bi, pi), bodyBox(bj, pj), pad))
  candidates.sort((a, b) => len(a) - len(b))
  return candidates.find(m => !hits(bi, plus(pi, m), bj, pj, pad - EPS)) ?? candidates[candidates.length - 1]!
}

/** The shortest move that takes a marker clear of a fixed rect. */
function rectMove(b: Body, p: Pos, rect: Rect, pad: number): Pos | null {
  if (!hitsRect(b, p, rect, pad - EPS)) return null
  const candidates: Pos[] = []
  const m = radialOut(p, b.r, rect, pad)
  if (m) candidates.push(m)
  candidates.push(...exits(circleBox(p, b.r), rect, pad))
  const l = labelRect(b, p)
  if (l) candidates.push(...exits(l, rect, pad))
  candidates.push(...exits(bodyBox(b, p), rect, pad))
  candidates.sort((a, b) => len(a) - len(b))
  return candidates.find(m => !hitsRect(b, plus(p, m), rect, pad - EPS)) ?? candidates[candidates.length - 1]!
}

/** The shortest move that takes a marker's label (not its circle) clear of a fixed rect. */
function labelMove(b: Body, p: Pos, rect: Rect, pad: number): Pos | null {
  const l = labelRect(b, p)
  if (!l || !rectsHit(l, rect, pad - EPS)) return null
  return exits(l, rect, pad).reduce((a, c) => len(c) < len(a) ? c : a)
}

/** Each body's offset from its anchor, rounded to tenths of a pixel; `[0, 0]` for one that needn't move. */
export function dodge(
  bodies: readonly Body[],
  { bounds, obstacles = [], pad = 2, dots = 0, iterations = 240 }: DodgeOptions = {},
): Offset[] {
  const pos: Pos[] = bodies.map(({ x, y }) => ({ x, y }))
  const area = bodies.map(b => max(b.r, 1) ** 2)
  const dotRects: Rect[] = dots > 0
    ? bodies.map(({ x, y }) => ({ x0: x - dots, y0: y - dots, x1: x + dots, y1: y + dots }))
    : []
  for (let it = 0; it < iterations; it++) {
    // A pull back toward the anchors, fading out over the first 70%, so the last passes only clear what's left
    const pull = 0.15 * max(0, 1 - it / (iterations * 0.7))
    if (pull > 0) for (let i = 0; i < bodies.length; i++) {
      pos[i]!.x += (bodies[i]!.x - pos[i]!.x) * pull
      pos[i]!.y += (bodies[i]!.y - pos[i]!.y) * pull
    }
    // Each pass: off the dots, then off each other, then off the obstacles and inside the bounds; where they conflict,
    // the later win, so a dot can stay covered, but markers don't overlap, cover an obstacle or leave the bounds
    for (let i = 0; i < dotRects.length; i++) {
      for (let j = 0; j < dotRects.length; j++) {
        // Its own anchor's dot only its label must clear (its circle starts on it)
        const m = (j === i ? labelMove : rectMove)(bodies[i]!, pos[i]!, dotRects[j]!, 1)
        if (m) { pos[i]!.x += m.x; pos[i]!.y += m.y }
      }
    }
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const m = pairMove(bodies[i]!, pos[i]!, bodies[j]!, pos[j]!, pad, i * bodies.length + j)
        if (!m) continue
        // The smaller marker moves more: each takes the other's share of their combined area
        const wi = area[j]! / (area[i]! + area[j]!)
        pos[i]!.x += m.x * wi; pos[i]!.y += m.y * wi
        pos[j]!.x -= m.x * (1 - wi); pos[j]!.y -= m.y * (1 - wi)
      }
    }
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!, p = pos[i]!
      for (const o of obstacles) {
        const m = rectMove(b, p, o, pad)
        if (m) { p.x += m.x; p.y += m.y }
      }
      if (bounds) {
        const halfW = max(b.r, (b.label?.w ?? 0) / 2)
        const below = b.label ? b.r + b.label.gap + b.label.h : b.r
        p.x = min(max(p.x, bounds.x0 + halfW), max(bounds.x0 + halfW, bounds.x1 - halfW))
        p.y = min(max(p.y, bounds.y0 + b.r), max(bounds.y0 + b.r, bounds.y1 - below))
      }
    }
  }
  const tenth = (v: number) => abs(v) < 0.05 ? 0 : round(v * 10) / 10
  return pos.map((p, i) => [tenth(p.x - bodies[i]!.x), tenth(p.y - bodies[i]!.y)])
}

/** Whether any two bodies at their offsets overlap (circle or label, either's), by more than `slack` px. */
export function overlaps(bodies: readonly Body[], offsets: readonly Offset[], slack = 0.5): boolean {
  const at = (i: number): Pos => ({ x: bodies[i]!.x + offsets[i]![0], y: bodies[i]!.y + offsets[i]![1] })
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      if (hits(bodies[i]!, at(i), bodies[j]!, at(j), -slack)) return true
    }
  }
  return false
}
