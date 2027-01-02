import { test, expect, type Page } from '@playwright/test'

/**
 * Section scroll spy (`useSectionSpy`, param mode; `src/sections.ts`, `specs/done/section-dogi.md`): the section in view
 * is named in `?p=`, which reaches the server (a `#fragment` doesn't), so a link to a plot can unfurl with its card.
 */

const HOME = ['rides', 'monthly', 'hourly', 'eve', 'eve-bars']
const BT = ['traffic', 'monthly', 'flow-map']

/** A section heading's offset from the viewport top. */
const headingTop = (page: Page, id: string) =>
  page.evaluate(id => Math.round(document.getElementById(id)?.getBoundingClientRect().top ?? NaN), id)

const pathAndQuery = (page: Page) => {
  const url = new URL(page.url())
  return decodeURIComponent(url.pathname + url.search + url.hash)
}

/** Parked at the section: its `scroll-margin-top` (1em of the heading's font) below the viewport top. */
const PARKED = [0, 40]

async function sectionIds(page: Page, ids: string[]) {
  for (const id of ids) await page.locator(`#${id}`).waitFor({ timeout: 20_000 })
  return page.$$eval('h2[id], h3[id]', hs => hs.map(h => h.id))
}

test.describe('Section spy', () => {
  test('/ and /bt list their sections as `h2|h3[id]`, in page order', async ({ page }) => {
    await page.goto('/')
    expect(await sectionIds(page, HOME)).toEqual(HOME)
    await page.goto('/bt')
    expect(await sectionIds(page, BT)).toEqual(BT)
  })

  for (const [id, code] of [['hourly', 'h'], ['eve-bars', 'b']]) {
    test(`a \`?p=${code}\` deep link lands on its section (\`#${id}\`)`, async ({ page }) => {
      await page.goto(`/?p=${code}`)
      await expect.poll(() => headingTop(page, id), { timeout: 20_000 }).toBeGreaterThanOrEqual(PARKED[0])
      await expect.poll(() => headingTop(page, id), { timeout: 20_000 }).toBeLessThanOrEqual(PARKED[1])
      expect(await page.evaluate(() => document.documentElement.style.visibility)).toBe('')
      expect(pathAndQuery(page)).toBe(`/?p=${code}`)
    })
  }

  test('an older `?p=<id>` link becomes `?p=<code>`, keeping the view params, and lands', async ({ page }) => {
    await page.goto('/?hx=w&p=hourly')
    await expect.poll(() => pathAndQuery(page), { timeout: 20_000 }).toBe('/?hx=w&p=h')
    await expect.poll(() => headingTop(page, 'hourly'), { timeout: 20_000 }).toBeLessThanOrEqual(PARKED[1])
  })

  test('an older `#id` link moves into `?p=`, keeping the view params, and lands', async ({ page }) => {
    await page.goto('/?hx=w&hg=d#hourly')
    await expect.poll(() => pathAndQuery(page), { timeout: 20_000 }).toBe('/?hx=w&hg=d&p=h')
    await expect.poll(() => headingTop(page, 'hourly'), { timeout: 20_000 }).toBeLessThanOrEqual(PARKED[1])
    await expect(page.locator('#hourly')).toHaveText('Avg hourly entries over the week')
  })

  test('reader scrolling names the section in view, and clears it at the top', async ({ page }) => {
    await page.goto('/?hx=w')
    await page.locator('#hourly').waitFor({ timeout: 20_000 })
    // Let late-loading plots settle, so the heading stays where the wheel puts it.
    await page.waitForTimeout(3_000)
    await page.mouse.move(640, 450)
    await page.mouse.wheel(0, await headingTop(page, 'hourly') - 100)
    await expect.poll(() => pathAndQuery(page), { timeout: 5_000 }).toBe('/?hx=w&p=h')
    await page.mouse.wheel(0, -(await page.evaluate(() => scrollY)))
    await expect.poll(() => pathAndQuery(page), { timeout: 5_000 }).toBe('/?hx=w')
  })

  test('a section heading links to `?p=<code>` with the current view, and clicking it jumps there', async ({ page }) => {
    await page.goto('/?hx=w&hg=d')
    const link = page.locator('h2#hourly > a')
    await expect(link).toHaveAttribute('href', '/?hx=w&hg=d&p=h', { timeout: 20_000 })
    // A jump scrolls once (unlike a deep link, which pursues its section), so let the plots above it render first.
    await expect.poll(() => page.locator('svg.pltly-svg').count(), { timeout: 20_000 }).toBeGreaterThanOrEqual(3)
    await page.waitForTimeout(1_000)
    await link.click()
    await expect.poll(() => pathAndQuery(page), { timeout: 5_000 }).toBe('/?hx=w&hg=d&p=h')
    await expect.poll(() => headingTop(page, 'hourly'), { timeout: 5_000 }).toBeLessThanOrEqual(PARKED[1])
  })

  test('reveals `<html>` when `?p=` names no section', async ({ page }) => {
    await page.goto('/?p=no-such-section')
    // The reveal hook's 5s fallback, plus margin.
    await page.waitForTimeout(6_000)
    expect(await page.evaluate(() => document.documentElement.style.visibility)).toBe('')
  })
})
