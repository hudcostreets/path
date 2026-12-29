import { test, expect, devices, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from '@playwright/test'

/**
 * The stations' pie map (`StationsMap`, under "Faregate entries vs exits"): `dodge` moves pies and names that would
 * overlap apart, with a leader from each moved pie to a dot on its station. On phones the core pane takes the width,
 * with Newark and Harrison in an inset over its lower left, and the clock at its lower right. A pie (or its name) takes
 * a tap, which opens its station's popup; the map, which doesn't drag, is back where it was once that closes.
 */

const STATIONS = [
  'Newark', 'Harrison', 'Journal Square', 'Grove Street', 'Exchange Place', 'Newport', 'Hoboken', 'WTC',
  'Christopher St.', '9th Street', '14th Street', '23rd Street', '33rd Street',
]
const DESKTOP: BrowserContextOptions = { viewport: { width: 1280, height: 900 } }
const PHONE: BrowserContextOptions = devices['Pixel 7']

// Each `openMap` opens a context, sized for its device; each test's are closed after it, passed or not
const contexts: BrowserContext[] = []
test.afterEach(async () => {
  await Promise.all(contexts.splice(0).map(c => c.close()))
})

/** The map at `hour`, or with the dial's "All", in a new page sized as `use` says. */
async function openMap(browser: Browser, use: BrowserContextOptions, hour: number | 'all'): Promise<Page> {
  const context = await browser.newContext(use)
  contexts.push(context)
  const page = await context.newPage()
  await page.goto(`/?p=eve${hour === 'all' ? '' : `&mh=${hour}`}`)
  await page.locator('#eve').scrollIntoViewIfNeeded()
  await expect(page.locator('.station-pie')).toHaveCount(STATIONS.length, { timeout: 20_000 })
  // "All" is text over the dial's center, which takes the click
  if (hour === 'all') await page.locator('.map-clock-panel').getByText('All', { exact: true }).click({ force: true })
  await expect(page.locator('.map-clock-big-label')).toHaveText(hour === 'all' ? 'All hours' : /am|pm/)
  // The data's in: each pie has its numbers (shown or not)
  await expect(page.locator('.station-pie .value-label-entry').filter({ hasText: /\d/ })).toHaveCount(STATIONS.length)
  await settled(page)
  return page
}

/** The markers, once they've stopped moving (pies grow, and `dodge` moves them, over 400ms, after each fit): the same
 *  in two reads half a second apart. */
async function settled(page: Page): Promise<Marker[]> {
  let last: Marker[] = []
  await expect.poll(async () => {
    const before = await markers(page)
    await page.waitForTimeout(500)
    last = await markers(page)
    return JSON.stringify(last) === JSON.stringify(before)
  }, { intervals: [0] }).toBe(true)
  return last
}

type Marker = { name: string, x: number, y: number, r: number, box: { l: number, t: number, r: number, b: number } }

/** Each station's pie (center, radius) and name box, as drawn. */
const markers = (page: Page): Promise<Marker[]> => page.locator('.station-pie').evaluateAll(els => els.map(e => {
  const g = e.querySelector('.station-glyph')!.getBoundingClientRect()
  const name = e.querySelector('.station-name')!
  const n = name.getBoundingClientRect()
  // The glyph's box is the icon's, 2px wider each way than the largest pie (80px), scaled with the pie
  return {
    name: name.textContent!, x: g.x + g.width / 2, y: g.y + g.height / 2, r: g.width / 2 * 80 / 82,
    box: { l: n.left, t: n.top, r: n.right, b: n.bottom },
  }
}))

/** `a~b` for each two stations whose pies or names overlap, by more than 1px. */
function overlapping(ms: Marker[]): string[] {
  const { hypot, max, min } = Math
  const boxes = (a: Marker['box'], b: Marker['box']) =>
    min(a.r, b.r) - max(a.l, b.l) > 1 && min(a.b, b.b) - max(a.t, b.t) > 1
  const pieOnBox = (m: Marker, b: Marker['box']) =>
    hypot(m.x - min(max(m.x, b.l), b.r), m.y - min(max(m.y, b.t), b.b)) < m.r - 1
  const out: string[] = []
  ms.forEach((a, i) => ms.slice(i + 1).forEach(b => {
    if (hypot(a.x - b.x, a.y - b.y) < a.r + b.r - 1 || boxes(a.box, b.box) || pieOnBox(a, b.box) || pieOnBox(b, a.box)) {
      out.push(`${a.name}~${b.name}`)
    }
  }))
  return out
}

const inside = (page: Page, inner: string, outer: string) => page.evaluate(([inner, outer]) => {
  const [a, b] = [inner, outer].map(sel => document.querySelector(sel)!.getBoundingClientRect())
  return [a.left >= b.left, a.top >= b.top, a.right <= b.right, a.bottom <= b.bottom]
}, [inner, outer])

for (const [label, use] of [['desktop', DESKTOP], ['phone', PHONE]] as const) {
  test(`${label}: no two stations' pies or names overlap, at rush hour, at night, and over all hours`, async ({ browser }) => {
    for (const hour of [8, 3, 'all'] as const) {
      const page = await openMap(browser, use, hour)
      expect({ hour, overlapping: overlapping(await markers(page)) }).toEqual({ hour, overlapping: [] })
    }
  })
}

test('desktop: the panes side by side, the clock over the Newark pane', async ({ browser }) => {
  const page = await openMap(browser, DESKTOP, 8)
  await expect(page.locator('.map-row--narrow')).toHaveCount(0)
  await expect(page.locator('.map-pane-nj .map-clock-control')).toHaveCount(1)
  await expect(page.locator('.map-inset-caption')).toBeHidden()
})

test('phone: Newark and Harrison an inset in the core pane, the clock whole at its lower right', async ({ browser }) => {
  const page = await openMap(browser, PHONE, 8)
  await expect(page.locator('.map-row--narrow')).toHaveCount(1)
  await expect(page.locator('.map-elide-divider')).toBeHidden()
  await expect(page.locator('.map-pane-core .map-clock-control')).toHaveCount(1)
  await expect(page.locator('.map-inset-caption')).toHaveText('← 8 km west')
  expect(await inside(page, '.map-pane-nj', '.map-pane-core')).toEqual([true, true, true, true])
  expect(await inside(page, '.map-clock-control', '.map-pane-core')).toEqual([true, true, true, true])
})

test("phone: a tap on each pie opens its own station's popup, and the map is where it was after", async ({ browser }) => {
  const page = await openMap(browser, PHONE, 8)
  const start = await markers(page)
  const popup = page.locator('.leaflet-popup-content strong')
  for (const name of STATIONS) {
    const m = (await settled(page)).find(m => m.name === name)!
    // Halfway out from the center, inside a wedge (the center is the wedges' shared corner)
    await page.touchscreen.tap(m.x, m.y + m.r / 2)
    await expect(popup).toHaveText([name])
    // Closed (by a tap: `click()` scrolls the page to the button first), where it is once the popup's map has panned
    // to fit it, and gone before the next tap: an open popup covers the pies above its own
    const button = page.locator('.leaflet-popup-close-button')
    let close = await button.boundingBox()
    await expect.poll(async () => {
      const prev = close
      await page.waitForTimeout(200)
      close = await button.boundingBox()
      return JSON.stringify(close) === JSON.stringify(prev)
    }, { intervals: [0] }).toBe(true)
    await page.touchscreen.tap(close!.x + close!.width / 2, close!.y + close!.height / 2)
    await expect(page.locator('.leaflet-popup')).toHaveCount(0)
  }
  expect(await settled(page)).toEqual(start)
})
