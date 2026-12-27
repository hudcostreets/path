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

/** Each toggle group's radios, as [name (its label's text, which names its icon), checked]. */
const radios = (scope: Locator, group: string) =>
  scope.locator(`.${group} input[type="radio"]`).evaluateAll(rs => rs.map(r => [r.closest('label')!.textContent, (r as HTMLInputElement).checked]))

test.describe('legend controls', () => {
  test('hourly, wide: mode and SOLO / HIGHLIGHT under the legend, left-aligned with it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/?p=h')
    const hourly = plot(page, 'hourly')
    expect(await offsetFromLegend(hourly)).toEqual([0, 6])
    const under = hourly.locator('.under-legend')
    expect(await radios(under, 'mode-toggle')).toEqual([['Stacked', true], ['Grouped', false], ['Lines', false]])
    expect(await radios(under, 'legend-mode-toggle')).toEqual([['Solo', true], ['Highlight', false]])
    expect(await hourly.locator('.plot-toggles .mode-toggle, .plot-toggles .legend-mode-toggle').count()).toBe(0)
    await hourly.getByRole('radio', { name: 'Highlight', exact: true }).click()
    await expect(page).toHaveURL(/[?&]hl=h(&|$)/)
    expect(await radios(under, 'legend-mode-toggle')).toEqual([['Solo', false], ['Highlight', true]])
    await hourly.getByRole('radio', { name: 'Lines', exact: true }).click()
    await expect(page).toHaveURL(/[?&]hm=l(&|$)/)
    expect(await radios(under, 'mode-toggle')).toEqual([['Stacked', false], ['Grouped', false], ['Lines', true]])
  })

  test('hourly, narrow: in the controls row, none under the legend', async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 900 })
    await page.goto('/?p=h')
    const hourly = plot(page, 'hourly')
    await hourly.locator('.pltly-legend-bg').waitFor({ timeout: 20_000 })
    const row = hourly.locator('.plot-toggles')
    expect(await radios(row, 'mode-toggle')).toEqual([['Stacked', true], ['Grouped', false], ['Lines', false]])
    expect(await radios(row, 'legend-mode-toggle')).toEqual([['Solo', true], ['Highlight', false]])
    expect(await hourly.locator('.under-legend').count()).toBe(0)
  })

  test('rides, wide: mode under the legend; none for a single-mode view', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    const rides = plot(page, 'rides')
    expect(await offsetFromLegend(rides)).toEqual([0, 6])
    const under = rides.locator('.under-legend')
    expect(await radios(under, 'mode-toggle')).toEqual([['Lines', true], ['Stacked', false]])
    await rides.getByRole('radio', { name: 'Stacked', exact: true }).click()
    await expect(page).toHaveURL(/[?&]rm=s(&|$)/)
    expect(await radios(under, 'mode-toggle')).toEqual([['Lines', false], ['Stacked', true]])
    await rides.getByRole('radio', { name: 'Recovery', exact: true }).click()
    await expect(rides.locator('.under-legend')).toHaveCount(0)
    expect(await rides.locator('.mode-toggle').count()).toBe(0)
  })

  test('B&T traffic, wide: stacked bars or lines (`?bm`); shares of 2019 are lines only', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/bt')
    const traffic = plot(page, 'traffic')
    expect(await offsetFromLegend(traffic)).toEqual([0, 6])
    const under = traffic.locator('.under-legend')
    expect(await radios(under, 'mode-toggle')).toEqual([['Stacked', true], ['Lines', false]])
    // A bar trace per crossing, and the stack's 12-month average
    expect(await marks(traffic)).toEqual({ bars: 6, scatter: 1 })
    await traffic.getByRole('radio', { name: 'Lines', exact: true }).click()
    await expect(page).toHaveURL(/[?&]bm=l(&|$)/)
    expect(await radios(under, 'mode-toggle')).toEqual([['Stacked', false], ['Lines', true]])
    await expect.poll(() => marks(traffic)).toEqual({ bars: 0, scatter: 6 })
    expect(await radios(under, 'legend-mode-toggle')).toEqual([['Solo', true], ['Highlight', false]])
    await traffic.getByRole('radio', { name: 'vs. 2019', exact: true }).click()
    await expect(traffic.locator('.mode-toggle')).toHaveCount(0)
  })

  test('by month, wide: grouped bars or a line per year (`?mm`)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/?p=m')
    const monthly = plot(page, 'monthly')
    expect(await offsetFromLegend(monthly)).toEqual([0, 6])
    const under = monthly.locator('.under-legend')
    expect(await radios(under, 'mode-toggle')).toEqual([['Grouped', true], ['Lines', false]])
    const years = await monthly.locator('.pltly-legend-item').count()
    expect(await marks(monthly)).toEqual({ bars: years, scatter: 0 })
    await monthly.getByRole('radio', { name: 'Lines', exact: true }).click()
    await expect(page).toHaveURL(/[?&]mm=l(&|$)/)
    await expect.poll(() => marks(monthly)).toEqual({ bars: 0, scatter: years })
  })
})

/** A plot's traces, by how they're drawn. */
const marks = (container: Locator) => container.evaluate(el => ({
  bars: el.querySelectorAll('.pltly-bars').length,
  scatter: el.querySelectorAll('.pltly-scatter').length,
}))
