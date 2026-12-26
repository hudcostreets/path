import { test, expect, Page, Locator } from '@playwright/test'
import { figure } from './plot-dom'

/**
 * Service-disruption notes (pltly's plot notes): each note's months as a band (±½ month around its first and last
 * points, clipped to the x range) with a numbered marker, and its text below the plot, opened by hovering a marker (or
 * a month it covers), pinned by clicking one, or all at once from the summary line.
 */

/** A plot's container (its H2 id sits on an inner `<span>`). */
function plot(page: Page, id: 'rides' | 'recovery' | 'rank'): Locator {
  return page.locator(`xpath=(//*[@id='${id}']/ancestor::div[contains(@class, 'plot-container')])[1]`)
}

const PREFIX = 'pltly-note:'
const isNote = (name: unknown): name is string => typeof name === 'string' && name.startsWith(PREFIX)

/** The notes a plot draws: [note id, band's x0, x1, marker text]. `null` until it draws. */
async function drawn(container: Locator): Promise<[string, unknown, unknown, string][] | null> {
  const f = await figure(container)
  if (!f) return null
  const markers = new Map((f.layout.annotations ?? []).filter(a => isNote(a.name)).map(a => [a.name, a.text]))
  return (f.layout.shapes ?? []).filter(s => isNote(s.name)).map(s => [
    (s.name as string).slice(PREFIX.length), s.x0, s.x1, markers.get(s.name) as string,
  ])
}

/** The notes open below the plots: [number, title (dates)]. */
const open = (page: Page) => page.locator('.plot-notes .pltly-note').evaluateAll(notes => notes.map(n => [
  n.querySelector('.pltly-note-marker')!.textContent!,
  n.querySelector('.pltly-note-title')!.textContent!,
]))

const summary = (page: Page) => page.locator('.plot-notes .pltly-notes-summary')
const marker = (container: Locator, n: number) => container.locator('.pltly-annotation', { hasText: new RegExp(`^${n}$`) })

const ALL_TIME = [
  ['sandy', '2012-10-16 12:00', '2013-02-15', '1'],
  ['wtc-exp-2014', '2014-01-16 12:00', '2014-12-16 12:00', '2'],
  ['uptown-2016', '2016-07-16 12:00', '2016-12-16 12:00', '3'],
  ['uptown-2018', '2018-06-16', '2018-10-16 12:00', '4'],
  ['wtc-2019', '2018-12-16 12:00', '2020-12-16 12:00', '5'],
]
const OPEN_ALL = [
  ['1', "Hurricane Sandy (Nov '12 – Feb '13)"],
  ['2', "WTC, Exchange Place closed most weekends (Feb '14 – Dec '14)"],
  ['3', "33rd St line closed weekends (Aug '16 – Dec '16)"],
  ['4', "33rd St line closed weekends (PTC) (Jul '18 – Oct '18)"],
  ['5', "WTC closed most weekends (Jan '19 – Dec '20)"],
]

test.describe('plot notes', () => {
  test('rides plot: numbered bands; the summary line opens and closes every note', async ({ page }) => {
    await page.goto('/')
    const rides = plot(page, 'rides')
    await expect.poll(() => drawn(rides), { timeout: 20_000 }).toEqual(ALL_TIME)
    await expect(summary(page)).toHaveText('▸ Notes on service disruptions (1, 2, 3, 4, 5)')
    expect(await open(page)).toEqual([])

    await summary(page).click()
    expect(await open(page)).toEqual(OPEN_ALL)
    // Floating tips only: no native `title`s
    await expect(page.locator('.plot-notes [title]')).toHaveCount(0)
    await summary(page).click()
    expect(await open(page)).toEqual([])
  })

  test('hovering a marker opens its note until the pointer leaves; clicking pins it', async ({ page }) => {
    await page.goto('/')
    const rides = plot(page, 'rides')
    await expect.poll(() => drawn(rides), { timeout: 20_000 }).toEqual(ALL_TIME)
    const two = [['2', "WTC, Exchange Place closed most weekends (Feb '14 – Dec '14)"]]

    await marker(rides, 2).hover()
    await expect.poll(() => open(page)).toEqual(two)
    await page.mouse.move(0, 0)
    await expect.poll(() => open(page)).toEqual([])

    await marker(rides, 2).click()
    await page.mouse.move(0, 0)
    await page.waitForTimeout(300)
    expect(await open(page)).toEqual(two)
    await expect(page.locator('.plot-notes .pltly-note-header')).toHaveAttribute('aria-pressed', 'true')
  })

  test('station page: the recovery plot clips its band to 2020+; the rank plot draws them all; one list', async ({ page }) => {
    await page.goto('/station/wtc')
    await expect.poll(() => drawn(plot(page, 'recovery')), { timeout: 20_000 }).toEqual([
      ['wtc-2019', '2020-01-01', '2020-12-16 12:00', '5'],
    ])
    await expect.poll(() => drawn(plot(page, 'rank'))).toEqual(ALL_TIME)
    await expect(summary(page)).toHaveCount(1)
    await summary(page).click()
    expect(await open(page)).toEqual(OPEN_ALL)
  })

  test('the Notes button (`a`) hides bands and list, and `?A` stays hidden on reload', async ({ page }) => {
    await page.goto('/')
    const rides = plot(page, 'rides')
    await expect.poll(() => drawn(rides), { timeout: 20_000 }).toEqual(ALL_TIME)
    await page.getByRole('button', { name: 'Notes', exact: true }).click()
    await expect(page).toHaveURL(/[?&]A(&|$)/)
    await expect.poll(() => drawn(rides)).toEqual([])
    await expect(summary(page)).toHaveCount(0)
    await page.reload()
    await expect.poll(() => drawn(rides), { timeout: 20_000 }).toEqual([])
  })
})
