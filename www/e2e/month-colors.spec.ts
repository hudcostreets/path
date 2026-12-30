import { test, expect, devices, Locator, Page } from '@playwright/test'
import { figure, plot } from './plot-dom'

/**
 * The by-month plots' year colors (`?mv`, `YearRamp`): shades of one hue by default, older → newer (lighter, in dark
 * mode). The swatch button ("Year colors") opens tk-gradient's editor under the controls: path's presets and
 * tk's, reversing, a stop's color, reset; a ⚠ on each year too close to the background or the mean lines. A bare
 * `?mv`, from the old "Hues" toggle, is the hues preset.
 */

/** The oldest and newest years' bar colors. */
async function endColors(page: Page): Promise<string[]> {
  const container = plot(page, 'monthly')
  const colors = ((await figure(container))?.data ?? [])
    .filter(t => /^\d{4}$/.test(String(t.name)))
    .map(t => (t.marker as { color: string }).color)
  return colors.length ? [colors[0], colors[colors.length - 1]] : []
}

/** Whether the first and last years' marks carry a ⚠. */
const endWarnings = (panel: Locator) => panel.locator('.tk-gr-mark').evaluateAll(ms => {
  const warned = ms.map(m => m.hasAttribute('data-low-contrast'))
  return [warned[0], warned[warned.length - 1]]
})

const mv = (page: Page) => new URL(page.url()).searchParams.get('mv')

for (const [label, path, first] of [['PATH rides', '/?p=m', 2012], ['B&T traffic', '/bt?p=m', 2011]] as const) {
  test.describe(`${label} by month: year colors`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('path-theme', 'dark'))
    })

    test('shades by default; the swatch opens the editor: presets, reverse, stop color, reset', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(path)
      const container = plot(page, 'monthly')
      await container.scrollIntoViewIfNeeded()
      await expect.poll(() => endColors(page)).toEqual(['#5b63b0', '#8189d6'])
      const button = container.getByRole('button', { name: 'Year colors', exact: true })
      await expect(button).toHaveAttribute('aria-expanded', 'false')
      await expect(container.locator('.year-ramp-panel')).toHaveCount(0)

      await button.click()
      await expect(button).toHaveAttribute('aria-expanded', 'true')
      const panel = container.locator('.year-ramp-panel')
      const preset = panel.locator('.tk-gr-controls select')
      await expect(preset).toHaveValue('shades')
      expect(await preset.locator('option').allTextContents()).toEqual(['shades', 'hues', 'viridis', 'inferno', 'magma', 'cividis', 'greys'])
      // A mark per year, none too close to the background or the mean lines
      await expect(panel.locator('.tk-gr-mark')).toHaveCount(await container.locator('.pltly-legend-item').count())
      await expect(panel.locator('.tk-gr-mark[data-low-contrast]')).toHaveCount(0)

      await preset.selectOption('hues')
      expect(mv(page)).toBe('hues')
      await expect.poll(() => endColors(page)).toEqual(['#bc3754', '#e8652e'])
      await panel.getByRole('button', { name: 'Reverse' }).click()
      expect(mv(page)).toBe('hues_r')
      await expect.poll(() => endColors(page)).toEqual(['#e8652e', '#bc3754'])

      // tk's whole ramps run into the floors at both ends
      await preset.selectOption('viridis')
      expect(mv(page)).toBe('viridis')
      expect(await endWarnings(panel)).toEqual([true, true])

      // Editing a stop makes the ramp the stops themselves, at years
      await preset.selectOption('shades')
      await panel.getByRole('slider', { name: /^Stop 1 of 2,/ }).focus()
      await panel.getByLabel('Stop color').fill('#ff0000')
      await expect.poll(() => mv(page)).toBe(`${first} ff0000 2026 8189d6`)
      await expect.poll(() => endColors(page)).toEqual(['#ff0000', '#8189d6'])
      await expect(preset).toHaveValue('')

      await panel.getByRole('button', { name: 'Reset' }).click()
      expect(mv(page)).toBeNull()
      await expect.poll(() => endColors(page)).toEqual(['#5b63b0', '#8189d6'])
    })

    test("editing a preset puts its stops on years (hues' middle one is a fraction of the bar)", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(`${path}&mv=hues`)
      const container = plot(page, 'monthly')
      await container.scrollIntoViewIfNeeded()
      await container.getByRole('button', { name: 'Year colors', exact: true }).click()
      const panel = container.locator('.year-ramp-panel')
      await panel.getByRole('slider', { name: /^Stop 2 of 3,/ }).focus()
      await panel.getByLabel('Stop color').fill('#ff0000')
      await expect.poll(() => mv(page)).toBe(`${first} bc3754 2021 ff0000 2026 e8652e`)
    })

    test('a bare `?mv` (the old "Hues" toggle) is the hues preset', async ({ page }) => {
      await page.goto(`${path}&mv`)
      await plot(page, 'monthly').scrollIntoViewIfNeeded()
      await expect.poll(() => endColors(page)).toEqual(['#bc3754', '#e8652e'])
    })

    test("the swatch's tip shows on a mouse's hover, not on a tap (which opens the editor)", async ({ page, browser }) => {
      const tip = 'Year colors: a preset, or your own along a bar'
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(path)
      const swatch = plot(page, 'monthly').getByRole('button', { name: 'Year colors', exact: true })
      // Hovers again if the plots above, still rendering, push the button out from under the pointer
      await expect(async () => {
        await swatch.hover()
        await expect(page.locator('.tk-tip')).toHaveText([tip], { timeout: 1000 })
      }).toPass()

      const phone = await browser.newContext({ ...devices['Pixel 7'] })
      const tapped = await phone.newPage()
      await tapped.goto(path)
      const button = plot(tapped, 'monthly').getByRole('button', { name: 'Year colors', exact: true })
      await button.tap()
      await expect(button).toHaveAttribute('aria-expanded', 'true')
      // Past the tip's open delay
      await tapped.waitForTimeout(1000)
      await expect(tapped.locator('.tk-tip')).toHaveCount(0)
      await phone.close()
    })
  })
}
