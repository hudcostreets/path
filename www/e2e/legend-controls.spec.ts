import { test, expect, Page, Locator } from '@playwright/test'

/**
 * What clicking a plot's legend does, SOLO / HIGHLIGHT (`LegendModeToggle`), sits by the legend (`useLegendControls`):
 * under its box on wide screens (`UnderLegend`), and centered under the figure on narrow ones (`.below-legend`), where
 * the legend runs along the figure's bottom. The plot's mode (`ModeToggle`) is in the controls row, at every width.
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

/** Which of a plot's control groups hold each toggle (`null` where it's absent). */
const homes = (container: Locator) => container.evaluate(el => {
  const home = (toggle: string) => {
    const t = el.querySelector(`.${toggle}`)
    return t ? ['under-legend', 'below-legend', 'plot-toggles'].find(c => t.closest(`.${c}`)) ?? 'elsewhere' : null
  }
  return { legendMode: home('legend-mode-toggle'), mode: home('mode-toggle') }
})

test.describe('legend controls', () => {
  test('hourly, wide: SOLO / HIGHLIGHT under the legend, left-aligned with it; mode in the controls row', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/?p=h')
    const hourly = plot(page, 'hourly')
    expect(await offsetFromLegend(hourly)).toEqual([0, 6])
    expect(await homes(hourly)).toEqual({ legendMode: 'under-legend', mode: 'plot-toggles' })
    const under = hourly.locator('.under-legend')
    const row = hourly.locator('.plot-toggles')
    expect(await radios(under, 'legend-mode-toggle')).toEqual([['Solo', true], ['Highlight', false]])
    expect(await radios(row, 'mode-toggle')).toEqual([['Stacked', true], ['Grouped', false], ['Lines', false]])
    await hourly.getByRole('radio', { name: 'Highlight', exact: true }).click()
    await expect(page).toHaveURL(/[?&]hl=h(&|$)/)
    expect(await radios(under, 'legend-mode-toggle')).toEqual([['Solo', false], ['Highlight', true]])
    await hourly.getByRole('radio', { name: 'Lines', exact: true }).click()
    await expect(page).toHaveURL(/[?&]hm=l(&|$)/)
    expect(await radios(row, 'mode-toggle')).toEqual([['Stacked', false], ['Grouped', false], ['Lines', true]])
  })

  test('hourly, narrow: SOLO / HIGHLIGHT centered under the figure; mode in the controls row', async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 900 })
    await page.goto('/?p=h')
    const hourly = plot(page, 'hourly')
    await hourly.locator('.pltly-legend-bg').waitFor({ timeout: 20_000 })
    expect(await homes(hourly)).toEqual({ legendMode: 'below-legend', mode: 'plot-toggles' })
    expect(await radios(hourly.locator('.below-legend'), 'legend-mode-toggle')).toEqual([['Solo', true], ['Highlight', false]])
    expect(await radios(hourly.locator('.plot-toggles'), 'mode-toggle')).toEqual([['Stacked', true], ['Grouped', false], ['Lines', false]])
    // Centered on the figure, as its legend is, and below the legend's box
    const [center, gap] = await hourly.evaluate(el => {
      const figure = el.querySelector('.pltly-legend-bg')!.closest('svg')!.getBoundingClientRect()
      const legend = el.querySelector('.pltly-legend-bg')!.getBoundingClientRect()
      const toggle = el.querySelector('.below-legend .legend-mode-toggle')!.getBoundingClientRect()
      return [Math.round((toggle.left + toggle.right) / 2 - (figure.left + figure.right) / 2), toggle.top - legend.bottom]
    })
    expect(center).toBe(0)
    expect(gap > 0).toBe(true)
  })

  test('rides, wide: mode in the controls row; none for a single-mode view', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    const rides = plot(page, 'rides')
    await rides.locator('.pltly-legend-bg').waitFor({ timeout: 20_000 })
    expect(await homes(rides)).toEqual({ legendMode: null, mode: 'plot-toggles' })
    const row = rides.locator('.plot-toggles').first()
    expect(await radios(row, 'mode-toggle')).toEqual([['Lines', true], ['Stacked', false]])
    await rides.getByRole('radio', { name: 'Stacked', exact: true }).click()
    await expect(page).toHaveURL(/[?&]rm=s(&|$)/)
    expect(await radios(row, 'mode-toggle')).toEqual([['Lines', false], ['Stacked', true]])
    await rides.getByRole('radio', { name: 'Recovery', exact: true }).click()
    await expect(rides.locator('.mode-toggle')).toHaveCount(0)
  })

  test('B&T traffic, wide: stacked bars or lines (`?bm`); shares of 2019 are lines only', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/bt')
    const traffic = plot(page, 'traffic')
    expect(await offsetFromLegend(traffic)).toEqual([0, 6])
    expect(await homes(traffic)).toEqual({ legendMode: 'under-legend', mode: 'plot-toggles' })
    const row = traffic.locator('.plot-toggles')
    expect(await radios(row, 'mode-toggle')).toEqual([['Stacked', true], ['Lines', false]])
    // A bar trace per crossing, and the stack's 12-month average
    expect(await marks(traffic)).toEqual({ bars: 6, scatter: 1 })
    await traffic.getByRole('radio', { name: 'Lines', exact: true }).click()
    await expect(page).toHaveURL(/[?&]bm=l(&|$)/)
    expect(await radios(row, 'mode-toggle')).toEqual([['Stacked', false], ['Lines', true]])
    await expect.poll(() => marks(traffic)).toEqual({ bars: 0, scatter: 6 })
    expect(await radios(traffic.locator('.under-legend'), 'legend-mode-toggle')).toEqual([['Solo', true], ['Highlight', false]])
    await traffic.getByRole('radio', { name: 'vs. 2019', exact: true }).click()
    await expect(traffic.locator('.mode-toggle')).toHaveCount(0)
    expect(await homes(traffic)).toEqual({ legendMode: 'under-legend', mode: null })
  })

  test('B&T E-ZPass, wide: SOLO / HIGHLIGHT too; a legend click solos its crossing, even grouped by vehicle', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/bt?m=e&g=v')
    const traffic = plot(page, 'traffic')
    expect(await offsetFromLegend(traffic)).toEqual([0, 6])
    expect(await homes(traffic)).toEqual({ legendMode: 'under-legend', mode: null })
    await traffic.locator('.pltly-legend-item', { hasText: 'Holland' }).click()
    await expect(page).toHaveURL(/[?&]c=h(&|$)/)
  })

  test('by month, wide: grouped bars or a line per year (`?mm`), in the controls row', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/?p=m')
    const monthly = plot(page, 'monthly')
    await monthly.locator('.pltly-legend-bg').waitFor({ timeout: 20_000 })
    expect(await homes(monthly)).toEqual({ legendMode: null, mode: 'plot-toggles' })
    const row = monthly.locator('.plot-toggles')
    expect(await radios(row, 'mode-toggle')).toEqual([['Grouped', true], ['Lines', false]])
    const years = await monthly.locator('.pltly-legend-item').count()
    expect(await marks(monthly)).toEqual({ bars: years, scatter: 0 })
    await monthly.getByRole('radio', { name: 'Lines', exact: true }).click()
    await expect(page).toHaveURL(/[?&]mm=l(&|$)/)
    // A line per year, and the months' mean
    await expect.poll(() => marks(monthly)).toEqual({ bars: 0, scatter: years + 1 })
  })
})

/** A plot's traces, by how they're drawn. */
const marks = (container: Locator) => container.evaluate(el => ({
  bars: el.querySelectorAll('.pltly-bars').length,
  scatter: el.querySelectorAll('.pltly-scatter').length,
}))
