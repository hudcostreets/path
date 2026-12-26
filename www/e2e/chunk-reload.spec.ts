import { test, expect, Page } from '@playwright/test'

/**
 * A lazy chunk that won't load (a deploy replaced it: the SPA fallback answers with `index.html`) reloads the page into
 * the new build (`main.tsx`'s `vite:preloadError` listener), at most once a minute. Vite fires that event only from a
 * build's dynamic imports, so these run against `pnpm preview` (`CI=1`), not the dev server.
 */

test.beforeEach(async ({ request }) => {
  const html = await (await request.get('/')).text()
  test.skip(html.includes('/@vite/client'), 'the Vite dev server serves modules, not chunks')
})

const AIRPORTS = /\/assets\/Airports-[\w-]+\.js$/

/** 404 the first `times` requests for the `Airports` chunk; returns how many it failed. */
async function failAirports(page: Page, times: number): Promise<() => number> {
  let failed = 0
  await page.route(AIRPORTS, route => {
    if (failed >= times) return route.continue()
    failed++
    return route.fulfill({ status: 404, body: 'not found' })
  })
  return () => failed
}

/** Each page load's path. */
function loads(page: Page): string[] {
  const paths: string[] = []
  page.on('load', () => paths.push(new URL(page.url()).pathname))
  return paths
}

test.describe('chunk reload', () => {
  test('a lazy chunk that fails once reloads the page, which then renders', async ({ page }) => {
    const failed = await failAirports(page, 1)
    const paths = loads(page)
    await page.goto('/airports')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Airport Traffic (ATD)', { timeout: 20_000 })
    expect([failed(), paths]).toEqual([1, ['/airports', '/airports']])
  })

  test('a chunk that keeps failing reloads only once', async ({ page }) => {
    const failed = await failAirports(page, Infinity)
    const paths = loads(page)
    await page.goto('/airports')
    await expect.poll(() => paths).toEqual(['/airports', '/airports'])
    await page.waitForTimeout(2_000)
    expect([failed(), paths]).toEqual([2, ['/airports', '/airports']])
  })
})
