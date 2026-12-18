/** Day-type colors, per theme. Dark mode's sit at OKLCH L ≈ 0.7, light enough to read on the dark background; light
 *  mode's at L ≈ 0.6, ≥ 3:1 on white. Weekday leans 10° toward orange and Sunday 20° toward pink, which keeps all four
 *  apart under protan / deutan color-blindness (ΔE ≥ 9 in both themes; checked with the dataviz skill's palette
 *  validator). DOM-free: the Worker's cards use the dark set. */
const PALETTES = {
  dark: { weekday: "#ff633b", saturday: "#5f9bff", sunday: "#ff3fc6", holiday: "#02b980" },
  light: { weekday: "#e03c02", saturday: "#1770f8", sunday: "#c40395", holiday: "#02a672" },
} as const

/** `weekday`, `saturday`, `sunday`, `holiday`, and `weekend`, which takes Saturday's color (the merged series stands
 *  in for it). */
export function dayTypeColors(dark: boolean): Record<string, string> {
  const p = PALETTES[dark ? "dark" : "light"]
  return { ...p, weekend: p.saturday }
}
