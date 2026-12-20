import { readFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { test, expect, Page } from '@playwright/test'

/**
 * `/files` (`src/FilesPage.tsx`) over a stubbed files API: `vite preview` serves no Worker, so the listings the Worker
 * would answer from `worker/files.json` are given here, and `data/2024.pqt`'s bytes are `fixtures/2024.pqt`: three rows
 * indexed by `(month, station)`, written by pandas with fastparquet, as the real per-year files are.
 */

const PQT = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures/2024.pqt'))

const LISTINGS: Record<string, unknown> = {
  '': { entries: [{ key: 'data/', isDir: true }, { key: 'www/', isDir: true }] },
  'data/': { entries: [
    { key: 'data/bt/', isDir: true },
    { key: 'data/2024-PATH-Monthly-Ridership-Report.pdf', size: 409600, isDir: false },
    { key: 'data/2024.pqt', size: PQT.length, isDir: false },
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
  await page.route('**/api/files/get?*', route => {
    const path = new URL(route.request().url()).searchParams.get('path')
    if (path !== 'data/2024.pqt') return route.fulfill({ status: 404, json: { error: `not found: ${path}` } })
    const range = route.request().headers()['range']?.match(/^bytes=(\d+)-(\d+)$/)
    if (!range) return route.fulfill({ body: PQT })
    const [start, end] = [Number(range[1]), Math.min(Number(range[2]), PQT.length - 1)]
    return route.fulfill({
      status: 206,
      headers: { 'Content-Range': `bytes ${start}-${end}/${PQT.length}` },
      body: PQT.subarray(start, end + 1),
    })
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

/** The listing's columns, as headed (the previews' disclosure column is `''`). */
async function columns(page: Page): Promise<string[]> {
  const head = page.locator('.files-page table').first().locator('thead tr')
  await expect(head).toBeVisible()
  return head.locator(':scope > *').evaluateAll(cs => cs.map(c => (c as HTMLElement).innerText.trim()))
}

/** The listing's rows (not their previews): name, rows, size, and where its dvx badge links (`''` for none), as displayed. */
async function rows(page: Page): Promise<string[][]> {
  const table = page.locator('.files-page table').first()
  await expect(table.locator('tbody tr').first()).toBeVisible()
  const heads = await columns(page)
  return table.locator(':scope > tbody > tr:not([data-preview])').evaluateAll((trs, heads) => trs.map(tr => {
    const cell = (col: string) => heads.includes(col) ? tr.children[heads.indexOf(col)] as HTMLElement : undefined
    const name = cell('name')!
    return [
      (name.querySelector('a:not(.dvx-badge)') as HTMLElement).innerText.trim(),
      cell('rows')?.innerText.trim() ?? '',
      cell('size')!.innerText.trim(),
      name.querySelector('.dvx-badge')?.getAttribute('href') ?? '',
    ]
  }), heads)
}

/** A table's header and body cells' text: headers without their sort glyph, and a merged cell (a run of one value)
 *  without its decorative ditto marks (`aria-hidden`), suffixed with the rows it spans. */
async function cells(table: ReturnType<Page['locator']>): Promise<string[][]> {
  return table.locator('tr').evaluateAll(trs => trs.map(tr => [...tr.children].map(c => {
    const shown = c.cloneNode(true) as HTMLElement
    shown.querySelectorAll('[aria-hidden="true"]').forEach(e => e.remove())
    const text = shown.textContent!.replace(/↕/g, '').trim()
    const span = (c as HTMLTableCellElement).rowSpan
    return span > 1 ? `${text} ×${span}` : text
  })))
}

test('lists directories from the files API, each page titled for its directory', async ({ page }) => {
  await page.goto('/files')
  await expect(page).toHaveTitle('PATH Data Files – Hudson County Complete Streets')
  expect(await columns(page)).toEqual(['name', 'size'])
  expect(await rows(page)).toEqual([
    ['📁 data/', '', '—', ''],
    ['📁 www/', '', '—', ''],
  ])

  await page.locator('.files-page tbody a', { hasText: 'data/' }).click()
  await expect(page).toHaveURL(/\/files\/data\/$/)
  await expect(page).toHaveTitle('data – PATH Data Files – Hudson County Complete Streets')
  await expect(page.locator('.files-page tbody tr')).toHaveCount(3)
  // Parquet row counts are read from each file's footer.
  await expect(page.locator('.files-page tbody tr').nth(2).locator('td').nth(2)).toHaveText('3')
  expect(await columns(page)).toEqual(['', 'name', 'rows', 'size'])
  expect(await rows(page)).toEqual([
    ['📁 bt/', '', '—', ''],
    ['2024-PATH-Monthly-Ridership-Report.pdf', '', '400.0 KB', '/files/data/2024-PATH-Monthly-Ridership-Report.pdf.dvc'],
    ['2024.pqt', '3', '1.3 KB', '/files/data/2024.pqt.dvc'],
  ])
})

test("a file previews in place, and parquet reads as pandas prints it: index first, months, grouped digits", async ({ page }) => {
  await page.goto('/files/data/')
  await page.getByRole('button', { name: 'Preview 2024.pqt' }).click()
  await expect(page).toHaveURL(/\/files\/data\/\?open=2024\.pqt$/)
  const preview = page.locator('[data-preview="data/2024.pqt"]')
  const table = preview.locator('table:not(details table)')
  await expect(table.locator('tbody tr')).toHaveCount(3)
  expect(await cells(table)).toEqual([
    ['month', 'station', 'total'],
    ['2024-01 ×2', 'Hoboken', '123,456'],
    ['Newark', '98,765'],
    ['2024-02', 'Hoboken', '130,000'],
  ])
  await expect(preview.getByText(/^rows /)).toHaveText('rows 1–3 / 3')
})

/** Answers `/api/dvx` for `DVX.path` with `info`. */
function routeDvx(page: Page, info: typeof DVX = DVX) {
  return page.route('**/api/dvx?*', route =>
    new URL(route.request().url()).searchParams.get('path') === DVX.path
      ? route.fulfill({ json: info })
      : route.fulfill({ status: 404, json: { error: 'not DVX-tracked here' } }))
}

test("a file's `.dvc` page shows its spec and versions, each linking to the file as of its commit, or marked unavailable", async ({ page }) => {
  await routeDvx(page)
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

test("at phone width, a `.dvc` page's versions fit the screen, even with a long `snake_case` word in a subject", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await routeDvx(page, { ...DVX, versions: [{ ...DVX.versions[0], subject: 'Run avg_weekday_month_grouped' }, ...DVX.versions.slice(1)] })
  await page.goto('/files/data/2024.pqt.dvc')
  await expect(page.locator('.dvc-versions tbody tr')).toHaveCount(3)
  const { scrollWidth, clientWidth } = await page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement
    return { scrollWidth, clientWidth }
  })
  expect(scrollWidth).toBe(clientWidth)
})

test('the home page links to it', async ({ page }) => {
  await page.goto('/')
  const link = page.locator('.abp-footer-links a', { hasText: 'files' })
  await expect(link).toHaveAttribute('href', '/files')
})
