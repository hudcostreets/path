import { test, expect, Page, Locator } from '@playwright/test'

/**
 * Legend drag-reorder (`specs/done/plot-modes.md`, "Order"): dragging a legend item sets the plot's order param (hourly
 * `?ho`, rides `?ro`), and a plain click still pins. Each test starts from the canonical order (`<kind>0`), so the
 * expected orders don't depend on the data's totals.
 */

/** A plot's container (its H2 id sits on an inner `<span>`). */
function plot(page: Page, id: string): Locator {
  return page.locator(`xpath=(//*[@id='${id}']/ancestor::div[contains(@class, 'plot-container')])[1]`)
}

async function legendNames(container: Locator): Promise<string[]> {
  await container.locator('.legend .traces .legendtext').first().waitFor({ timeout: 20_000 })
  return container.locator('.legend .traces .legendtext').allTextContents()
}

function legendItem(container: Locator, name: string): Locator {
  const exact = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
  return container.locator('.legend .traces').filter({ has: container.page().locator('.legendtext', { hasText: exact }) })
}

/** Plotly counts a legend `mousedown` within this many ms of the previous one (a drag's included) as a double-click. */
const PLOTLY_DOUBLE_CLICK_MS = 300

/** Drag legend item `from` to just above item `to` (so it lands in `to`'s slot), in small steps, as a hand would, and
 *  holding it there a moment: a drag faster than Plotly's double-click window would turn the next click into a
 *  double-click. */
async function dragLegendItem(page: Page, container: Locator, from: string, to: string) {
  await container.locator('.legend').scrollIntoViewIfNeeded()
  const src = (await legendItem(container, from).boundingBox())!
  const dst = (await legendItem(container, to).boundingBox())!
  await page.mouse.move(src.x + 20, src.y + src.height / 2)
  await page.mouse.down()
  await page.mouse.move(dst.x + 20, dst.y + 2, { steps: 10 })
  await page.waitForTimeout(PLOTLY_DOUBLE_CLICK_MS)
  await page.mouse.up()
  // Off the legend, so no item stays hovered.
  await page.mouse.move(0, 0)
}

const param = (page: Page, key: string) => new URL(page.url()).searchParams.get(key)

/** Each legend item's inline font weight (pltly bolds the pinned one). */
async function legendWeights(container: Locator): Promise<[string, string][]> {
  return container.locator('.legend .traces .legendtext').evaluateAll(ts => ts.map(t => [t.textContent!, (t as SVGTextElement).style.fontWeight]))
}

// `hourly-view.ts`'s `STATIONS`, and the rides legend's names for them (`displayName`).
const HOURLY_STATIONS = [
  'Christopher St.', '9th Street', '14th Street', '23rd Street', '33rd Street', 'WTC', 'Newark', 'Harrison',
  'Journal Square', 'Grove Street', 'Exchange Place', 'Newport', 'Hoboken',
]
const RIDES_STATIONS = HOURLY_STATIONS.map(s => s === 'Christopher St.' ? 'Christopher St' : s)
/** The last of 13 moved to the front: Lehmer code [12, 0, …], index 12 · 12! = 5748019200, in base 64. */
const LAST_FIRST = '5Mcz00'

test.describe('legend drag-reorder', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
  })

  test('hourly: a drag sets ?ho without pinning; a click still pins', async ({ page }) => {
    await page.goto('/?p=h&ho=s0')
    const hourly = plot(page, 'hourly')
    expect(await legendNames(hourly)).toEqual(HOURLY_STATIONS)

    await dragLegendItem(page, hourly, 'Hoboken', 'Christopher St.')
    await expect.poll(() => param(page, 'ho')).toBe(`s${LAST_FIRST}`)
    expect(await legendNames(hourly)).toEqual(['Hoboken', ...HOURLY_STATIONS.slice(0, -1)])
    expect(param(page, 's')).toBe(null)

    await legendItem(hourly, 'WTC').click()
    await expect.poll(() => param(page, 's')).toBe('w')
    expect(param(page, 'ho')).toBe(`s${LAST_FIRST}`)
    expect(await legendNames(hourly)).toEqual(['Hoboken', ...HOURLY_STATIONS.slice(0, -1)])
  })

  test('hourly, grouped: the drag reorders the bars too', async ({ page }) => {
    await page.goto('/?p=h&hg=r')
    const hourly = plot(page, 'hourly')
    expect(await legendNames(hourly)).toEqual(['Entries', 'Exits'])
    await dragLegendItem(page, hourly, 'Exits', 'Entries')
    await expect.poll(() => param(page, 'ho')).toBe('r1')
    expect(await legendNames(hourly)).toEqual(['Exits', 'Entries'])
    // Grouped bars draw in legend order, left to right.
    expect(await hourly.evaluate(el => (el.querySelector('.js-plotly-plot') as unknown as { data: { name: string }[] }).data.map(d => d.name))).toEqual(['Exits', 'Entries'])
  })

  test('rides: a drag sets ?ro without pinning; a click still pins', async ({ page }) => {
    await page.goto('/?p=r&ro=s0')
    const rides = plot(page, 'rides')
    expect(await legendNames(rides)).toEqual(RIDES_STATIONS)

    await dragLegendItem(page, rides, 'Hoboken', 'Christopher St')
    await expect.poll(() => param(page, 'ro')).toBe(`s${LAST_FIRST}`)
    expect(await legendNames(rides)).toEqual(['Hoboken', ...RIDES_STATIONS.slice(0, -1)])
    expect(param(page, 's')).toBe(null)

    await legendItem(rides, 'Newark').click()
    await expect.poll(() => param(page, 's')).toBe('n')
    expect(param(page, 'ro')).toBe(`s${LAST_FIRST}`)
  })

  test('station page rides: a drag reorders the day types; a click still pins', async ({ page }) => {
    await page.goto('/station/hoboken?m=t&ro=d0')
    const rides = plot(page, 'rides')
    expect(await legendNames(rides)).toEqual(['Weekday', 'Weekend'])

    await dragLegendItem(page, rides, 'Weekend', 'Weekday')
    // Weekend before Weekday, the other day types after: Lehmer code [1, 0, 0, 0], index 4! = 24 = "O".
    await expect.poll(() => param(page, 'ro')).toBe('dO')
    expect(await legendNames(rides)).toEqual(['Weekend', 'Weekday'])
    expect(await legendWeights(rides)).toEqual([['Weekend', ''], ['Weekday', '']])

    await legendItem(rides, 'Weekday').click()
    await page.mouse.move(0, 0)
    await expect.poll(() => legendWeights(rides)).toEqual([['Weekend', ''], ['Weekday', '600']])
    expect(param(page, 'ro')).toBe('dO')
  })
})
