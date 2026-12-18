/** Plot modes (stacked or grouped bars, lines) and series order: defaults, URL params, trace order. DOM-free: the
 *  Worker's cards import it. Spec: `specs/plot-modes.md`. */
import type { Param } from "use-prms/core"

const { floor } = Math

export type PlotMode = "lines" | "stack" | "group"

const MODE_CODES: Record<PlotMode, string> = { lines: "l", stack: "s", group: "g" }
const CODE_MODES: Record<string, PlotMode> = { l: "lines", s: "stack", g: "group" }

/** `?<key>=l|s|g`; absent: the view's default. */
export const modeParam: Param<PlotMode | null> = {
  encode: m => m === null ? undefined : MODE_CODES[m],
  decode: s => (s && CODE_MODES[s]) || null,
}

/** The requested mode, if the view allows it; else the view's default, `allowed[0]`. */
export function resolveMode(requested: PlotMode | null, allowed: readonly PlotMode[]): PlotMode {
  return requested && allowed.includes(requested) ? requested : allowed[0]
}

/** Base-64 digits, digits first, so small values read as numbers. URL-safe. */
const B64 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_"

export function toB64(n: number): string {
  let s = ""
  do {
    s = B64[n % 64] + s
    n = floor(n / 64)
  } while (n > 0)
  return s
}

export function fromB64(s: string): number | null {
  if (!s) return null
  let n = 0
  for (const c of s) {
    const d = B64.indexOf(c)
    if (d < 0) return null
    n = n * 64 + d
  }
  return n
}

/** Indexes stay exact doubles through 18! (< 2⁵³). */
const MAX_PERM = 18

/** `perm`'s index among the permutations of `canonical`, in lexicographic order (its Lehmer code, read as a
 *  mixed-radix number). */
export function permIndex(perm: readonly string[], canonical: readonly string[]): number {
  if (canonical.length > MAX_PERM) throw new Error(`permIndex: ${canonical.length} items > ${MAX_PERM}`)
  if (perm.length !== canonical.length || new Set(perm).size !== perm.length || perm.some(n => !canonical.includes(n))) {
    throw new Error(`permIndex: [${perm}] isn't a permutation of [${canonical}]`)
  }
  const rest = [...canonical]
  let i = 0
  for (const name of perm) {
    const k = rest.indexOf(name)
    i = i * rest.length + k
    rest.splice(k, 1)
  }
  return i
}

/** The permutation of `canonical` at index `i` (`permIndex`'s inverse); null past the last (`i ≥ n!`). */
export function fromPermIndex(i: number, canonical: readonly string[]): string[] | null {
  const ks: number[] = []
  for (let radix = 1; radix <= canonical.length; radix++) {
    ks.unshift(i % radix)
    i = floor(i / radix)
  }
  if (i > 0) return null
  const rest = [...canonical]
  return ks.map(k => rest.splice(k, 1)[0])
}

/** A full order of one kind of series (all of its canonical list, permuted). */
export type SeriesOrder = { kind: string, order: string[] }

/** `?<key>=<kind><b64>`: a permutation of the kind's canonical list (`kinds[kind]`), by index (`permIndex`).
 *  Relative to the canonical list, not to a view's default order, so its meaning doesn't shift with the data. */
export function orderParam(kinds: Record<string, readonly string[]>): Param<SeriesOrder | null> {
  return {
    encode: o => o === null ? undefined : `${o.kind}${toB64(permIndex(o.order, kinds[o.kind]))}`,
    decode: s => {
      if (!s) return null
      const kind = s[0]
      const canonical = kinds[kind]
      const i = fromB64(s.slice(1))
      if (!canonical || i === null) return null
      const order = fromPermIndex(i, canonical)
      return order && { kind, order }
    },
  }
}

export type RankedSeries = { name: string, y: readonly (number | null)[] }

const total = (y: readonly (number | null)[]) => y.reduce<number>((s, v) => s + (v ?? 0), 0)
const lastValue = (y: readonly (number | null)[]) => {
  for (let i = y.length - 1; i >= 0; i--) if (y[i] !== null && y[i] !== undefined) return y[i]!
  return 0
}

/** The default display order (the legend's, top to bottom):
 *  - stack: by total, largest at the bottom, so the legend mirrors the stack;
 *  - lines: by `rank` (total, or the last value, where lines end at the right edge), largest on top;
 *  - group: as given (the canonical order): bars left to right as the legend top to bottom.
 *  `series` holds the values over the shown range; ties keep their given order. */
export function defaultOrder(series: readonly RankedSeries[], mode: PlotMode, { rank = "total" }: { rank?: "total" | "last" } = {}): string[] {
  if (mode === "group") return series.map(s => s.name)
  const key = mode === "lines" && rank === "last" ? lastValue : total
  const ranked = series.map(s => ({ name: s.name, v: key(s.y) }))
  const sorted = [...ranked].sort((a, b) => mode === "stack" ? a.v - b.v : b.v - a.v)
  return sorted.map(s => s.name)
}

/** The display order of a view's series (`names`): the custom order's, where there is one, else the default. Series
 *  the custom order lacks go last. */
export function displayOrder(names: readonly string[], custom: readonly string[] | null, dflt: readonly string[]): string[] {
  if (!custom) return [...dflt]
  return [...custom.filter(n => names.includes(n)), ...names.filter(n => !custom.includes(n))]
}

/** The full order to persist after the legend is dragged to `dragged`: the shown series take the dragged order, in
 *  the slots they held; the rest keep theirs. `full`: the custom order, or (none yet) the display order, then the
 *  canonical list's other names. */
export function reorder(full: readonly string[], dragged: readonly string[]): string[] {
  const shown = new Set(dragged)
  let k = 0
  return full.map(n => shown.has(n) ? dragged[k++] : n)
}

/** The full order behind a display order: the custom one, or the display order, then `canonical`'s other names. */
export function fullOrder(custom: readonly string[] | null, display: readonly string[], canonical: readonly string[]): string[] {
  return custom ? [...custom] : [...display, ...canonical.filter(n => !display.includes(n))]
}

/** Plotly trace order and `legend.traceorder` for a display order. Plotly stacks traces bottom-up and draws later
 *  lines over earlier ones, so stacks and lines run reversed (the legend's top item is the stack's top, or the line
 *  drawn on top); groups run as displayed (bars left to right). */
export function traceOrder(display: readonly string[], mode: PlotMode): { names: string[], legend: "normal" | "reversed" } {
  return mode === "group"
    ? { names: [...display], legend: "normal" }
    : { names: [...display].reverse(), legend: "reversed" }
}

/** `series`, in `names`' order (names without a series are skipped). */
export function inOrder<T extends { name: string }>(series: readonly T[], names: readonly string[]): T[] {
  const byName = new Map(series.map(s => [s.name, s]))
  return names.flatMap(n => byName.get(n) ?? [])
}

/** How a plot draws its series. */
export interface SeriesLayout<S> {
  mode: PlotMode
  /** The legend's order, top to bottom. */
  display: string[]
  /** The series in trace order (`traceOrder`). */
  traces: S[]
  legend: "normal" | "reversed"
}

/** A view's mode (`mode`, where `modes` allows it; else the first) and display order (`order`'s, where its kind is
 *  `kind`; else `dflt`, or `defaultOrder`'s by `rank`), and its series in trace order. `series` holds the values the
 *  default order ranks (those over the shown range). */
export function seriesLayout<S extends RankedSeries>(series: readonly S[], { modes, mode: requested, kind, order, rank, dflt }: {
  modes: readonly PlotMode[]
  mode?: PlotMode | null
  kind: string
  order?: SeriesOrder | null
  rank?: "total" | "last"
  dflt?: readonly string[]
}): SeriesLayout<S> {
  const mode = resolveMode(requested ?? null, modes)
  const names = series.map(s => s.name)
  const custom = order?.kind === kind ? order.order : null
  const display = displayOrder(names, custom, dflt ?? defaultOrder(series, mode, { rank }))
  const { names: traceNames, legend } = traceOrder(display, mode)
  return { mode, display, traces: inOrder(series, traceNames), legend }
}

/** The order param after the legend (showing `display`) is dragged to `dragged`. */
export function seriesReorder(kind: string, order: SeriesOrder | null | undefined, display: readonly string[], dragged: readonly string[], canonical: readonly string[]): SeriesOrder {
  const custom = order?.kind === kind ? order.order : null
  return { kind, order: reorder(fullOrder(custom, display, canonical), dragged) }
}
