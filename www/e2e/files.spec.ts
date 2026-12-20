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

const DVX = {
  path: 'data/2024.pqt',
  size: 13270,
  git: false,
  repo: 'hudcostreets/path',
  dvc: 'outs:\n- md5: 33333333333333333333333333333333\n  size: 13270\n  path: 2024.pqt\n',
  versions: [
    { sha: '3'.repeat(40), date: '2026-03-01T12:00:00-05:00', subject: 'Update PATH ridership data', md5: '3'.repeat(32), size: 13270 },
    { sha: '2'.repeat(40), date: '2026-02-01T12:00:00-05:00', subject: 'Regenerate parquets', md5: '2'.repeat(32), size: 13300, missing: true },
    { sha: '1'.repeat(40), date: '2026-01-01T12:00:00-05:00', subject: 'Track derived data with DVX', md5: '1'.repeat(32), size: 20378 },
  ],
}

/** The listing's rows: name, size, and where its dvx badge links (`''` for none), as displayed. */
async function rows(page: Page): Promise<string[][]> {
  const table = page.locator('.files-page tbody')
  await expect(table.locator('tr').first()).toBeVisible()
  return table.locator('tr').evaluateAll(trs => trs.map(tr => {
    const [name, size] = [...tr.querySelectorAll('td')]
    return [
      (name.querySelector('a:not(.dvx-badge)') as HTMLElement).innerText.trim(),
      (size as HTMLElement).innerText.trim(),
      name.querySelector('.dvx-badge')?.getAttribute('href') ?? '',
    ]
  }))
}

test('lists directories from the files API, each page titled for its directory', async ({ page }) => {
  await page.goto('/files')
  await expect(page).toHaveTitle('PATH Data Files – Hudson County Complete Streets')
  expect(await rows(page)).toEqual([
    ['📁 data/', '—', ''],
    ['📁 www/', '—', ''],
  ])

  await page.locator('.files-page tbody a', { hasText: 'data/' }).click()
  await expect(page).toHaveURL(/\/files\/data\/$/)
  await expect(page).toHaveTitle('data – PATH Data Files – Hudson County Complete Streets')
  await expect(page.locator('.files-page tbody tr')).toHaveCount(3)
  expect(await rows(page)).toEqual([
    ['📁 bt/', '—', ''],
    ['2024-PATH-Monthly-Ridership-Report.pdf', '400.0 KB', '/files/data/2024-PATH-Monthly-Ridership-Report.pdf.dvc'],
    ['2024.pqt', '13.0 KB', '/files/data/2024.pqt.dvc'],
  ])
})

test("a file's `.dvc` page shows its spec and versions, each linking to the file as of its commit, or marked unavailable", async ({ page }) => {
  await page.route('**/api/dvx?*', route =>
    new URL(route.request().url()).searchParams.get('path') === DVX.path
      ? route.fulfill({ json: DVX })
      : route.fulfill({ status: 404, json: { error: 'not DVX-tracked here' } }))
  await page.goto('/files/data/2024.pqt.dvc')
  await expect(page).toHaveTitle('2024.pqt.dvc – PATH Data Files – Hudson County Complete Streets')
  await expect(page.locator('.dvc-summary')).toHaveText('2024.pqt · 13.0 KB · in the DVX cache · on GitHub')
  await expect(page.locator('.dvc-spec')).toHaveText(DVX.dvc)
  await expect(page.locator('.dvc-versions-heading')).toHaveText('3 versions')
  const versions = await page.locator('.dvc-versions tbody tr').evaluateAll(trs => trs.map(tr => {
    const [date, commit, size] = [...tr.querySelectorAll('td')]
    return [
      (date as HTMLElement).innerText.trim(),
      date.querySelector('a')?.getAttribute('href') ?? '',
      (commit as HTMLElement).innerText.trim(),
      commit.querySelector('a')!.getAttribute('href'),
      (size as HTMLElement).innerText.trim(),
    ]
  }))
  expect(versions).toEqual([
    ['2026-03-01latest', '/files/data/2024.pqt', '3333333 Update PATH ridership data', `https://github.com/hudcostreets/path/commit/${'3'.repeat(40)}`, '13.0 KB'],
    ['2026-02-01unavailable', '', '2222222 Regenerate parquets', `https://github.com/hudcostreets/path/commit/${'2'.repeat(40)}`, '13.0 KB'],
    ['2026-01-01', '/files/@1111111/data/2024.pqt', '1111111 Track derived data with DVX', `https://github.com/hudcostreets/path/commit/${'1'.repeat(40)}`, '19.9 KB'],
  ])
  await page.locator('.dvc-unavailable').hover()
  await expect(page.getByRole('tooltip')).toHaveText("This version's bytes were never pushed to the DVX cache, so it can't be opened.")
})

test('the home page links to it', async ({ page }) => {
  await page.goto('/')
  const link = page.locator('.abp-footer-links a', { hasText: 'files' })
  await expect(link).toHaveAttribute('href', '/files')
})
