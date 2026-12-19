import { test, expect, Page } from '@playwright/test'

/**
 * `/files` (`src/FilesPage.tsx`) over a stubbed files API: `vite preview` serves no Worker, so the listings the Worker
 * would answer from `worker/files.json` are given here.
 */

const LISTINGS: Record<string, unknown> = {
  '': { entries: [{ key: 'data/', isDir: true }, { key: 'www/', isDir: true }] },
  'data/': { entries: [
    { key: 'data/bt/', isDir: true },
    { key: 'data/2024-PATH-Monthly-Ridership-Report.pdf', size: 409600, isDir: false },
    { key: 'data/2024.pqt', size: 13270, isDir: false },
  ] },
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/files/list?*', route => {
    const prefix = new URL(route.request().url()).searchParams.get('prefix') ?? ''
    const body = LISTINGS[prefix]
    return body
      ? route.fulfill({ json: body })
      : route.fulfill({ status: 404, json: { error: `not found: ${prefix}` } })
  })
})

/** The listing's rows: name and size, as displayed. */
async function rows(page: Page): Promise<string[][]> {
  const table = page.locator('.files-page tbody')
  await expect(table.locator('tr').first()).toBeVisible()
  return table.locator('tr').evaluateAll(trs => trs.map(tr =>
    [...tr.querySelectorAll('td')].slice(0, 2).map(td => (td as HTMLElement).innerText.trim())
  ))
}

test('lists directories from the files API, each page titled for its directory', async ({ page }) => {
  await page.goto('/files')
  await expect(page).toHaveTitle('PATH Data Files – Hudson County Complete Streets')
  expect(await rows(page)).toEqual([
    ['📁 data/', '—'],
    ['📁 www/', '—'],
  ])

  await page.locator('.files-page tbody a', { hasText: 'data/' }).click()
  await expect(page).toHaveURL(/\/files\/data\/$/)
  await expect(page).toHaveTitle('data – PATH Data Files – Hudson County Complete Streets')
  await expect(page.locator('.files-page tbody tr')).toHaveCount(3)
  expect(await rows(page)).toEqual([
    ['📁 bt/', '—'],
    ['2024-PATH-Monthly-Ridership-Report.pdf', '400.0 KB'],
    ['2024.pqt', '13.0 KB'],
  ])
})

test('the home page links to it', async ({ page }) => {
  await page.goto('/')
  const link = page.locator('.abp-footer-links a', { hasText: 'files' })
  await expect(link).toHaveAttribute('href', '/files')
})
