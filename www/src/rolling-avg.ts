/** The trailing `window`-point mean at each point; `null` until a full window is in. The 12-month average lines over
 *  the rides and B&T traffic stacks. DOM-free: the Worker's cards draw the same lines. */
export function rollingAvg(values: number[], window: number): (number | null)[] {
  return values.map((_, i) => {
    if (i < window - 1) return null
    let sum = 0
    for (let j = i - window + 1; j <= i; j++) sum += values[j]
    return sum / window
  })
}
