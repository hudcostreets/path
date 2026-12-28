import { test, expect, Page, Locator } from '@playwright/test'
import { figure, plot } from './plot-dom'

/**
 * The by-month plots' means (`byMonthFigure`, pltly's `withMeans`), per `?ma`:
 * - every year (the default): grouped, a line across each month's bars (pltly's `groupmeans`; a line and its underlay
 *   per month), with the mean in the hover box's title; as lines, a dotted line through the means, with a hover row;
 * - a window (`?ma=5`): each year's trailing mean, over its bars (joined to the next year's) and in its hover row;
 * - off (`?ma=0`): none.
 */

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

/** A year's hover row: its value, and its trailing mean where it has one (`2024 : 412,345 (5-yr avg 398,765)`). */
function yearRow(row: string): { year: number, value: number, avg: number | null } {
  const m = row.match(/^(\d{4}) : ([\d,]+)(?: \(5-yr avg ([\d,]+)\))?$/)
  if (!m) throw new Error(`not a year's row: ${row}`)
  const num = (s: string) => Number(s.replace(/,/g, ''))
  return { year: num(m[1]), value: num(m[2]), avg: m[3] === undefined ? null : num(m[3]) }
}

const withQuery = (path: string, q: string) => `${path}${path.includes('?') ? '&' : '?'}${q}`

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
      expect(title).toMatch(/^Mar · avg \d{1,3}(,\d{3})+$/)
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
      expect(rows[years]).toMatch(/^avg : \d{1,3}(,\d{3})+$/)
    })

    test("a 5-year window (`?ma=5`): each year's mean with the 4 before it, joined across its month's bars, and in its row", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(withQuery(path, 'ma=5'))
      const container = plot(page, 'monthly')
      await container.locator('.pltly-legend-item').first().waitFor({ timeout: 20_000 })
      // A segment (a line and its underlay) from each year's mean to the next's, in each month where both have one
      const ys = (await figure(container))!.data.map(t => t.y as (number | null)[])
      const has = (k: number, i: number) => k >= 4 && ys.slice(k - 4, k + 1).every(y => typeof y[i] === 'number')
      let segments = 0
      for (let i = 0; i < 12; i++) for (let k = 1; k < ys.length; k++) if (has(k - 1, i) && has(k, i)) segments++
      await expect(container.locator('.pltly-groupmeans path')).toHaveCount(2 * segments)
      const { title, rows } = await hoverAt(page, container, 0.22)
      expect(title).toBe('Mar')
      const parsed = rows.map(yearRow).sort((a, b) => a.year - b.year)
      // The first 4 years have no mean; each other's is its value's with the 4 years' before it (rows round each).
      expect(parsed.map(r => r.avg === null)).toEqual(parsed.map((_, k) => k < 4))
      parsed.slice(4).forEach((r, j) => {
        const mean = parsed.slice(j, j + 5).reduce((sum, p) => sum + p.value, 0) / 5
        expect(Math.abs(r.avg! - mean)).toBeLessThanOrEqual(1)
      })
    })

    test('lines, a 5-year window: the dotted line is the latest 5 years\' mean, named in its row', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(withQuery(path, 'mm=l&ma=5'))
      const container = plot(page, 'monthly')
      await container.locator('.pltly-legend-item').first().waitFor({ timeout: 20_000 })
      const years = await container.locator('.pltly-legend-item').count()
      await expect(container.locator('.pltly-scatter')).toHaveCount(years + 1)
      const { rows } = await hoverAt(page, container, 0.22)
      const parsed = rows.slice(0, years).map(yearRow).sort((a, b) => a.year - b.year)
      const mean = parsed.slice(-5).reduce((sum, p) => sum + p.value, 0) / 5
      const m = rows[years].match(/^5-yr avg : ([\d,]+)$/)
      expect(m).not.toBeNull()
      expect(Math.abs(Number(m![1].replace(/,/g, '')) - mean)).toBeLessThanOrEqual(1)
    })

    test('off (`?ma=0`): no means, in either mode', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(withQuery(path, 'ma=0'))
      const container = plot(page, 'monthly')
      await container.locator('.pltly-legend-item').first().waitFor({ timeout: 20_000 })
      await expect(container.locator('.pltly-groupmeans path')).toHaveCount(0)
      const { title, rows } = await hoverAt(page, container, 0.22)
      expect(title).toBe('Mar')
      expect(rows.map(yearRow).every(r => r.avg === null)).toBe(true)
      await page.goto(withQuery(path, 'ma=0&mm=l'))
      await container.locator('.pltly-legend-item').first().waitFor({ timeout: 20_000 })
      const years = await container.locator('.pltly-legend-item').count()
      await expect(container.locator('.pltly-scatter')).toHaveCount(years)
    })

    test('the picker: "All yrs" (the default, no `?ma`), "5 yr", "Off"', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(path)
      const container = plot(page, 'monthly')
      await container.locator('.pltly-legend-item').first().waitFor({ timeout: 20_000 })
      const picker = container.locator('.plot-toggles .mean-toggle')
      const pressed = () => picker.getByRole('radio').evaluateAll(rs => rs.flatMap(r => (r as HTMLInputElement).checked ? [r.getAttribute('aria-label') ?? r.closest('label')?.textContent?.trim()] : []))
      expect(await pressed()).toEqual(['All yrs'])
      await picker.getByRole('radio', { name: '5 yr', exact: true }).click()
      await expect(page).toHaveURL(/[?&]ma=5(&|$)/)
      expect((await hoverAt(page, container, 0.22)).title).toBe('Mar')
      await picker.getByRole('radio', { name: 'Off', exact: true }).click()
      await expect(page).toHaveURL(/[?&]ma=0(&|$)/)
      await expect(container.locator('.pltly-groupmeans path')).toHaveCount(0)
      await picker.getByRole('radio', { name: 'All yrs', exact: true }).click()
      await expect(page).not.toHaveURL(/[?&]ma=/)
      await expect(container.locator('.pltly-groupmeans path')).toHaveCount(24)
    })
  })
}
