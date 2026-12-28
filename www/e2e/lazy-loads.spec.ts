import { test, expect, type Page } from '@playwright/test'
import { plot } from './plot-dom'

/** URLs of the requests `page` makes from here on. */
function requests(page: Page): string[] {
  const urls: string[] = []
  page.on('request', r => urls.push(r.url()))
  return urls
}

/** The parquet reads: `/all.pqt` etc. from the dev server; content-addressed `/.dvc/cache/…` URLs in a build. */
const isData = (url: string) => /\.pqt$|\/\.dvc\/cache\//.test(new URL(url).pathname)

test.describe('Home page: rarely used parts load on demand', () => {
  test('the stations map loads when scrolled near, not with the page', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    const urls = requests(page)
    await page.goto('/')
    await plot(page, 'rides').locator('.pltly-legend-item').first().waitFor()
    await page.waitForLoadState('networkidle')
    expect({
      mapModule: urls.filter(u => u.includes('StationsMap')),
      tiles: urls.filter(u => u.includes('tiles.stadiamaps.com')),
      leaflet: await page.locator('.leaflet-container').count(),
      placeholders: await page.locator('.map-placeholder').count(),
    }).toEqual({ mapModule: [], tiles: [], leaflet: 0, placeholders: 1 })

    await plot(page, 'hourly').scrollIntoViewIfNeeded()
    await page.locator('.map-pane-core.leaflet-container').waitFor()
    expect(await page.locator('.map-placeholder').count()).toEqual(0)
  })

  test('"Plot data" loads its JSON viewer when opened', async ({ page }) => {
    await page.goto('/')
    const drawer = page.locator('details', { has: page.locator('summary', { hasText: 'Plot data' }) })
    await drawer.waitFor()
    expect(await page.locator('.react-json-view').count()).toEqual(0)
    await drawer.locator('summary').click()
    await expect(drawer.locator('.react-json-view')).toHaveCount(1)
  })

  test('plots reading the same file share one download', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    const urls = requests(page)
    await page.goto('/')
    await plot(page, 'hourly').locator('.pltly-legend-item').first().waitFor()
    // The map reads the hourly plot's file: bring it in too.
    await plot(page, 'hourly').scrollIntoViewIfNeeded()
    await page.locator('.map-pane-core.leaflet-container').waitFor()
    await page.waitForLoadState('networkidle')
    const data = urls.filter(isData)
    // `all` (rides, by month), `hourly` (hourly, the map), `entries_vs_exits` (the bars)
    expect({ files: data.length, unique: new Set(data).size }).toEqual({ files: 3, unique: 3 })
  })
})
