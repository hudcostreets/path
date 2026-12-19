/** Width-adaptive tick labels for evenly spaced (category-like) axes: as many labels as fit, unrotated. */

/** One way to label the axis: a tick every `step` slots (from slot 0), slot `i` labeled `label(i)`. */
export interface TickOption {
  step: number
  label: (i: number) => string
}

export interface Ticks {
  /** The ticked slots. */
  idxs: number[]
  text: string[]
}

/** Px of Plotly's default tick font (12px Open Sans) per character; its digits are tabular, and "a" / "p" are as wide. */
export const TICK_CHAR_PX = 7.6

export interface FitTicksOpts {
  /** Labels' px widths; default `TICK_CHAR_PX` per character. */
  measure?: (text: string) => number
  /** Ticks closer than this read as clutter even when their labels fit. */
  minSpacing?: number
  /** Px between adjacent labels. */
  gap?: number
}

/** Ticks for `n` evenly spaced slots across `width` px: the first of `options` (most to least preferred) whose ticks are
 *  at least `minSpacing` apart, and whose adjacent labels (centered on their ticks) keep `gap` px between them; else
 *  the last option. */
export function fitTicks(n: number, width: number, options: TickOption[], opts: FitTicksOpts = {}): Ticks {
  const { measure = (t: string) => t.length * TICK_CHAR_PX, minSpacing = 26, gap = 6 } = opts
  for (const [k, { step, label }] of options.entries()) {
    const idxs = Array.from({ length: Math.ceil(n / step) }, (_, j) => j * step)
    const text = idxs.map(label)
    const spacing = width / n * step
    const widths = text.map(measure)
    const fits = spacing >= minSpacing && widths.every((w, j) => j === 0 || (widths[j - 1] + w) / 2 + gap <= spacing)
    if (fits || k === options.length - 1) return { idxs, text }
  }
  throw new Error("fitTicks: no options")
}
