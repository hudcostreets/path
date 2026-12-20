/** Plotly's `~s` format: SI suffix, 3 significant digits, no trailing zeros ("500", "1.5k", "12k"). The card's ticks
 *  and labels use it, and so do the plot's peak/trough labels, so the two read the same. */
export function si(n: number): string {
  const [d, suffix] = n >= 1e6 ? [1e6, 'M'] : n >= 1e3 ? [1e3, 'k'] : [1, '']
  return `${+(n / d).toPrecision(3)}${suffix}`
}

/** A ratio as a signed percentage: "+27%", "-12.2%". The entries-vs-exits bars' gaps, and the cards' changes. */
export function signedPct(r: number, digits = 0): string {
  return `${r >= 0 ? '+' : ''}${(r * 100).toFixed(digits)}%`
}
