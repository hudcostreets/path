import type { Locator, Page } from '@playwright/test'
import type { Layout, Trace } from 'pltly/svg'

/** What the chart in (or around) `container` last drew: its `data` and `layout`, from pltly's `figureOf`, which
 *  `plot-utils.tsx` puts on `window` (plotly kept them on its div, as `gd._fullData` / `_fullLayout`); `null` before it
 *  draws. Solo-hidden traces are still in `data`: see `drawnTraces`. */
export function figure(container: Locator): Promise<{ data: Trace[], layout: Layout } | null> {
  return container.evaluate(el => {
    const f = (window as unknown as { figureOf(el: Element): { data: Trace[], layout: Layout } | undefined }).figureOf(el)
    return f ? { data: f.data, layout: f.layout } : null
  })
}

/** Names of the traces with marks drawn (bars or scatter), by legend text, in trace order: a solo-hidden
 *  (`legendonly`) trace draws none. */
export function drawnTraces(container: Locator): Promise<string[]> {
  return container.evaluate(el => {
    const groups = el.querySelectorAll('g.pltly-bars[data-trace], g.pltly-scatter[data-trace]')
    const idxs = [...new Set([...groups].map(g => g.getAttribute('data-trace')!))]
    return idxs.map(i => el.querySelector(`.pltly-legend-item[data-trace="${i}"] > text`)?.textContent?.trim() ?? `#${i}`)
  })
}

/** A plot's container, by its section's heading id (which sits on an inner `<span>`). */
export function plot(page: Page, id: string): Locator {
  return page.locator(`xpath=(//*[@id='${id}']/ancestor::div[contains(@class, 'plot-container')])[1]`)
}
