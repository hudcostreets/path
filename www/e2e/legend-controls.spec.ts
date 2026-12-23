import { test, expect, Page, Locator } from '@playwright/test'

/**
 * A plot's legend controls (`useLegendControls`): its mode icons (`ModeToggle`) and SOLO / HIGHLIGHT
 * (`LegendModeToggle`), under the plot's legend on wide screens (`UnderLegend`), and in the controls row on narrow ones,
 * where the legend runs horizontally below the plot.
 */

/** A plot's container (its H2 id sits on an inner `<span>`). */
function plot(page: Page, id: string): Locator {
  return page.locator(`xpath=(//*[@id='${id}']/ancestor::div[contains(@class, 'plot-container')])[1]`)
}

/** Where the controls sit relative to the legend's box: [left offset, gap below], in px. */
async function offsetFromLegend(container: Locator): Promise<[number, number]> {
  await container.locator('.pltly-legend-bg').waitFor({ timeout: 20_000 })
  await expect(container.locator('.under-legend')).toBeVisible()
  return container.evaluate(el => {
    const legend = el.querySelector('.pltly-legend-bg')!.getBoundingClientRect()
    const controls = el.querySelector('.under-legend')!.getBoundingClientRect()
    return [Math.round(controls.left - legend.left), Math.round(controls.top - legend.bottom)]
  })
}

/** Each toggle group's buttons, as [aria-label, aria-pressed]. */
const buttons = (scope: Locator, group: string) =>
  scope.locator(`.${group} button`).evaluateAll(bs => bs.map(b => [b.getAttribute('aria-label'), b.getAttribute('aria-pressed')]))

test.describe('legend controls', () => {
  test('hourly, wide: mode and SOLO / HIGHLIGHT under the legend, left-aligned with it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/?p=h')
    const hourly = plot(page, 'hourly')
    expect(await offsetFromLegend(hourly)).toEqual([0, 6])
    const under = hourly.locator('.under-legend')
    expect(await buttons(under, 'mode-toggle')).toEqual([['Stacked bars', 'true'], ['Grouped bars', 'false'], ['Lines', 'false']])
    expect(await buttons(under, 'legend-mode-toggle')).toEqual([['Solo', 'true'], ['Highlight', 'false']])
    expect(await hourly.locator('.plot-toggles .mode-toggle, .plot-toggles .legend-mode-toggle').count()).toBe(0)
    await hourly.getByRole('button', { name: 'Highlight', exact: true }).click()
    await expect(page).toHaveURL(/[?&]hl=h(&|$)/)
    expect(await buttons(under, 'legend-mode-toggle')).toEqual([['Solo', 'false'], ['Highlight', 'true']])
    await hourly.getByRole('button', { name: 'Lines', exact: true }).click()
    await expect(page).toHaveURL(/[?&]hm=l(&|$)/)
    expect(await buttons(under, 'mode-toggle')).toEqual([['Stacked bars', 'false'], ['Grouped bars', 'false'], ['Lines', 'true']])
  })

  test('hourly, narrow: in the controls row, none under the legend', async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 900 })
    await page.goto('/?p=h')
    const hourly = plot(page, 'hourly')
    await hourly.locator('.pltly-legend-bg').waitFor({ timeout: 20_000 })
    const row = hourly.locator('.plot-toggles')
    expect(await buttons(row, 'mode-toggle')).toEqual([['Stacked bars', 'true'], ['Grouped bars', 'false'], ['Lines', 'false']])
    expect(await buttons(row, 'legend-mode-toggle')).toEqual([['Solo', 'true'], ['Highlight', 'false']])
    expect(await hourly.locator('.under-legend').count()).toBe(0)
  })

  test('rides, wide: mode under the legend; none for a single-mode view', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    const rides = plot(page, 'rides')
    expect(await offsetFromLegend(rides)).toEqual([0, 6])
    const under = rides.locator('.under-legend')
    expect(await buttons(under, 'mode-toggle')).toEqual([['Lines', 'true'], ['Stacked bars', 'false']])
    await rides.getByRole('button', { name: 'Stacked bars', exact: true }).click()
    await expect(page).toHaveURL(/[?&]rm=s(&|$)/)
    expect(await buttons(under, 'mode-toggle')).toEqual([['Lines', 'false'], ['Stacked bars', 'true']])
    await rides.getByRole('button', { name: 'Recovery', exact: true }).click()
    await expect(rides.locator('.under-legend')).toHaveCount(0)
    expect(await rides.locator('.mode-toggle').count()).toBe(0)
  })
})
