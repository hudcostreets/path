import { test, expect, Page, Locator } from '@playwright/test'

/**
 * The by-month plots' monthly means, over the years but 2020–21 (`byMonthTraces`): grouped, a line across each month's
 * bars (pltly's `groupmeans`; a line and its underlay per month), with the mean in the hover box's title; as lines, a
 * dotted line through the means, with a hover row.
 */

/** A plot's container (its H2 id sits on an inner `<span>`). */
function plot(page: Page, id: string): Locator {
  return page.locator(`xpath=(//*[@id='${id}']/ancestor::div[contains(@class, 'plot-container')])[1]`)
}

/** The unified hover box's title and rows, hovering the plot area at a fraction of its width. */
async function hoverAt(page: Page, container: Locator, fx: number): Promise<{ title: string, rows: string[] }> {
  await container.scrollIntoViewIfNeeded()
  const area = (await container.locator('.pltly-svg').first().boundingBox())!
  await page.mouse.move(area.x + area.width * fx, area.y + area.height * 0.45)
  const box = container.locator('.pltly-hover-unified')
  await box.locator('.title').waitFor()
  return box.evaluate(el => ({
    title: el.querySelector('.title')!.textContent!,
    rows: [...el.querySelectorAll('.title ~ *')].map(r => r.textContent!.replace(/\s+/g, ' ').trim()).filter(Boolean),
  }))
}

for (const [label, path] of [['PATH rides', '/?p=m'], ['B&T traffic', '/bt']] as const) {
  test.describe(`${label} by month: monthly means`, () => {
    test('grouped: a line across each month, the mean in the hover title', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(path)
      const container = plot(page, 'monthly')
      await container.locator('.pltly-legend-item').first().waitFor({ timeout: 20_000 })
      // 12 months, a line and its underlay each
      await expect(container.locator('.pltly-groupmeans path')).toHaveCount(24)
      const { title } = await hoverAt(page, container, 0.22)
      expect(title).toMatch(/^Mar · avg \d{1,3}(,\d{3})+ \(excl\. 2020–21\)$/)
    })

    test('lines: a dotted line through the means, with a hover row', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(`${path}${path.includes('?') ? '&' : '?'}mm=l`)
      const container = plot(page, 'monthly')
      await container.locator('.pltly-legend-item').first().waitFor({ timeout: 20_000 })
      const years = await container.locator('.pltly-legend-item').count()
      await expect(container.locator('.pltly-groupmeans path')).toHaveCount(0)
      await expect(container.locator('.pltly-scatter')).toHaveCount(years + 1)
      const { title, rows } = await hoverAt(page, container, 0.22)
      expect(title).toBe('Mar')
      expect(rows.length).toBe(years + 1)
      expect(rows[years]).toMatch(/^avg \(excl\. 2020–21\) : \d{1,3}(,\d{3})+$/)
    })
  })
}
