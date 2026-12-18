import { test, expect, Page, Locator } from '@playwright/test'

/**
 * SOLO / HIGHLIGHT (`LegendModeToggle`): icon buttons under the plot's legend on wide screens (`UnderLegend`), and in
 * the controls row on narrow ones, where the legend runs horizontally below the plot.
 */

/** The hourly plot's container (its H2 id sits on an inner `<span>`). */
function hourly(page: Page): Locator {
  return page.locator(`xpath=(//*[@id='hourly']/ancestor::div[contains(@class, 'plot-container')])[1]`)
}

/** Where the icons sit relative to the legend's box: [left offset, gap below], in px. */
async function offsetFromLegend(page: Page): Promise<[number, number]> {
  const container = hourly(page)
  await container.locator('.legend .bg').waitFor({ timeout: 20_000 })
  await expect(container.locator('.under-legend')).toBeVisible()
  return container.evaluate(el => {
    const legend = el.querySelector('.legend .bg')!.getBoundingClientRect()
    const icons = el.querySelector('.under-legend')!.getBoundingClientRect()
    return [Math.round(icons.left - legend.left), Math.round(icons.top - legend.bottom)]
  })
}

const labels = (scope: Locator) =>
  scope.locator('.legend-mode-toggle button').evaluateAll(bs => bs.map(b => [b.getAttribute('aria-label'), b.getAttribute('aria-pressed')]))

test.describe('legend mode icons', () => {
  test('wide: under the legend, left-aligned with it; HIGHLIGHT sets `?hl=h`', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/?p=hourly')
    expect(await offsetFromLegend(page)).toEqual([0, 2])
    expect(await labels(hourly(page).locator('.under-legend'))).toEqual([['Solo', 'true'], ['Highlight', 'false']])
    expect(await hourly(page).locator('.plot-toggles .legend-mode-toggle').count()).toBe(0)
    await hourly(page).getByRole('button', { name: 'Highlight', exact: true }).click()
    await expect(page).toHaveURL(/[?&]hl=h(&|$)/)
    expect(await labels(hourly(page).locator('.under-legend'))).toEqual([['Solo', 'false'], ['Highlight', 'true']])
  })

  test('narrow: in the controls row, none under the legend', async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 900 })
    await page.goto('/?p=hourly')
    await hourly(page).locator('.legend .bg').waitFor({ timeout: 20_000 })
    expect(await labels(hourly(page).locator('.plot-toggles'))).toEqual([['Solo', 'true'], ['Highlight', 'false']])
    expect(await hourly(page).locator('.under-legend').count()).toBe(0)
  })
})
