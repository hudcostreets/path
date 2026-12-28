import { test, expect, Page } from '@playwright/test'
import { figure, plot } from './plot-dom'

/** The by-month plots' year colors: shades of one hue by default, older → newer (lighter, in dark mode); with "Hues"
 *  (`?mv`), a hue each, along Inferno. */

/** The oldest and newest years' bar colors. */
async function endColors(page: Page): Promise<string[]> {
  const container = plot(page, 'monthly')
  await container.scrollIntoViewIfNeeded()
  const colors = ((await figure(container))?.data ?? [])
    .filter(t => /^\d{4}$/.test(String(t.name)))
    .map(t => (t.marker as { color: string }).color)
  return colors.length ? [colors[0], colors[colors.length - 1]] : []
}

for (const [label, path] of [['PATH rides', '/?p=m'], ['B&T traffic', '/bt']] as const) {
  test(`${label} by month: years in shades of one hue; "Hues" gives each its own, in the URL`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('path-theme', 'dark'))
    await page.goto(path)
    await expect.poll(() => endColors(page)).toEqual(['#5b63b0', '#8189d6'])
    await plot(page, 'monthly').getByRole('button', { name: 'Hues' }).click()
    await expect(page).toHaveURL(/[?&]mv(&|$)/)
    await expect.poll(() => endColors(page)).toEqual(['#b73a51', '#fcffa4'])
  })
}
