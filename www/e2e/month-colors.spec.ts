import { test, expect, devices, Locator, Page } from '@playwright/test'
import { figure, plot } from './plot-dom'

/**
 * The by-month plots' year colors (`?mv`, `YearRamp`): shades of one hue by default, older → newer (lighter, in dark
 * mode). The swatch button ("Year colors") opens tk-gradient's editor under the controls: path's presets and
 * tk's, reversing, a stop's color, reset; a ⚠ on each year too close to the background or the mean lines. A bare
 * `?mv`, from the old "Hues" toggle, is the hues preset.
 */

/** The oldest and newest years' bar colors. */
async function endColors(page: Page): Promise<string[]> {
  const container = plot(page, 'monthly')
  const colors = ((await figure(container))?.data ?? [])
    .filter(t => /^\d{4}$/.test(String(t.name)))
    .map(t => (t.marker as { color: string }).color)
  return colors.length ? [colors[0], colors[colors.length - 1]] : []
}

/** Whether the first and last years' marks carry a ⚠. */
const endWarnings = (panel: Locator) => panel.locator('.tk-gr-mark').evaluateAll(ms => {
  const warned = ms.map(m => m.hasAttribute('data-low-contrast'))
  return [warned[0], warned[warned.length - 1]]
})

const mv = (page: Page) => new URL(page.url()).searchParams.get('mv')

/** Set the selected stop's color through tk-gradient's picker: its swatch button opens it, the Hex field takes it. */
async function setStopColor(panel: Locator, hex: string) {
  await panel.getByRole('button', { name: /^Stop color,/ }).click()
  const field = panel.getByRole('textbox', { name: 'Hex' })
  await field.fill(hex)
  await field.press('Enter')
}

for (const [label, path, first] of [['PATH rides', '/?p=m', 2012], ['B&T traffic', '/bt?p=m', 2011]] as const) {
  test.describe(`${label} by month: year colors`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('path-theme', 'dark'))
    })

    test('shades by default; the swatch opens the editor: presets, reverse, stop color, reset', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(path)
      const container = plot(page, 'monthly')
      await container.scrollIntoViewIfNeeded()
      await expect.poll(() => endColors(page)).toEqual(['#5b63b0', '#8189d6'])
      const button = container.getByRole('button', { name: 'Year colors', exact: true })
      await expect(button).toHaveAttribute('aria-expanded', 'false')
      await expect(container.locator('.year-ramp-panel')).toHaveCount(0)

      await button.click()
      await expect(button).toHaveAttribute('aria-expanded', 'true')
      const panel = container.locator('.year-ramp-panel')
      const preset = panel.locator('.tk-gr-controls select')
      await expect(preset).toHaveValue('shades')
      expect(await preset.locator('option').allTextContents()).toEqual(['shades', 'hues', 'viridis', 'inferno', 'magma', 'cividis', 'greys'])
      // A mark per year, none too close to the background or the mean lines
      await expect(panel.locator('.tk-gr-mark')).toHaveCount(await container.locator('.pltly-legend-item').count())
      await expect(panel.locator('.tk-gr-mark[data-low-contrast]')).toHaveCount(0)

      await preset.selectOption('hues')
      expect(mv(page)).toBe('hues')
      await expect.poll(() => endColors(page)).toEqual(['#bc3754', '#e8652e'])
      await panel.getByRole('button', { name: 'Reverse' }).click()
      expect(mv(page)).toBe('hues_r')
      await expect.poll(() => endColors(page)).toEqual(['#e8652e', '#bc3754'])

      // tk's whole ramps run into the floors at both ends
      await preset.selectOption('viridis')
      expect(mv(page)).toBe('viridis')
      expect(await endWarnings(panel)).toEqual([true, true])

      // Editing a stop makes the ramp the stops themselves, at years
      await preset.selectOption('shades')
      await panel.getByRole('slider', { name: /^Stop 1 of 2,/ }).focus()
      await setStopColor(panel, '#ff0000')
      await expect.poll(() => mv(page)).toBe(`${first} ff0000 2026 8189d6`)
      await expect.poll(() => endColors(page)).toEqual(['#ff0000', '#8189d6'])
      await expect(preset).toHaveValue('')

      await panel.getByRole('button', { name: 'Reset' }).click()
      expect(mv(page)).toBeNull()
      await expect.poll(() => endColors(page)).toEqual(['#5b63b0', '#8189d6'])
    })

    test("editing a preset puts its stops on years (hues' middle one is a fraction of the bar)", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(`${path}&mv=hues`)
      const container = plot(page, 'monthly')
      await container.scrollIntoViewIfNeeded()
      await container.getByRole('button', { name: 'Year colors', exact: true }).click()
      const panel = container.locator('.year-ramp-panel')
      await panel.getByRole('slider', { name: /^Stop 2 of 3,/ }).focus()
      await setStopColor(panel, '#ff0000')
      await expect.poll(() => mv(page)).toBe(`${first} bc3754 2021 ff0000 2026 e8652e`)
    })

    test('edits undo and redo, by ↶ ↷ or ⌘Z / ⇧⌘Z; a drag is one step; the history outlives the panel', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(path)
      const container = plot(page, 'monthly')
      await container.scrollIntoViewIfNeeded()
      const swatch = container.getByRole('button', { name: 'Year colors', exact: true })
      await swatch.click()
      const panel = container.locator('.year-ramp-panel')
      const [undo, redo] = [panel.getByRole('button', { name: 'Undo' }), panel.getByRole('button', { name: 'Redo' })]
      await expect(undo).toBeDisabled()
      await expect(redo).toBeDisabled()

      await panel.locator('.tk-gr-controls select').selectOption('hues')
      await panel.getByRole('button', { name: 'Reverse' }).click()
      expect(mv(page)).toBe('hues_r')

      // Keys, from a handle: two undos remove one of its stops, and focus stays in the editor for the redo
      await panel.getByRole('slider', { name: /^Stop 3 of 3,/ }).focus()
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => mv(page)).toBe('hues')
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => mv(page)).toBeNull()
      await expect(undo).toBeDisabled()
      await page.keyboard.press('ControlOrMeta+Shift+z')
      await expect.poll(() => mv(page)).toBe('hues')

      // A drag, however many moves, is one step
      const handle = await panel.getByRole('slider', { name: /^Stop 2 of 3,/ }).boundingBox()
      const [x, y] = [handle!.x + handle!.width / 2, handle!.y + handle!.height / 2]
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x - 120, y, { steps: 6 })
      await page.mouse.up()
      await expect.poll(() => mv(page)).toMatch(new RegExp(`^${first} bc3754 20\\d\\d [0-9a-f]{6} 2026 e8652e$`))
      const dragged = mv(page)
      // Left of where it was, 2021
      expect(+dragged!.split(' ')[2]!).toBeLessThan(2021)
      await undo.click()
      await expect.poll(() => mv(page)).toBe('hues')
      await redo.click()
      await expect.poll(() => mv(page)).toBe(dragged)

      // Closing the panel keeps the history
      await swatch.click()
      await expect(panel).toHaveCount(0)
      await swatch.click()
      await expect(undo).toBeEnabled()
      await undo.click()
      await expect.poll(() => mv(page)).toBe('hues')
    })

    test('a bare `?mv` (the old "Hues" toggle) is the hues preset', async ({ page }) => {
      await page.goto(`${path}&mv`)
      await plot(page, 'monthly').scrollIntoViewIfNeeded()
      await expect.poll(() => endColors(page)).toEqual(['#bc3754', '#e8652e'])
    })

    test("on a phone, the plot shows a stop's color as its hue is dragged, before the finger lifts; the drag undoes as one step", async ({ browser }) => {
      const phone = await browser.newContext({ ...devices['Pixel 7'] })
      const page = await phone.newPage()
      await page.addInitScript(() => localStorage.setItem('path-theme', 'dark'))
      await page.goto(path)
      const container = plot(page, 'monthly')
      await container.scrollIntoViewIfNeeded()
      await expect.poll(() => endColors(page)).toEqual(['#5b63b0', '#8189d6'])
      await container.getByRole('button', { name: 'Year colors', exact: true }).tap()
      const panel = container.locator('.year-ramp-panel')
      await panel.getByRole('slider', { name: /^Stop 1 of 2,/ }).focus()
      const swatch = panel.getByRole('button', { name: /^Stop color,/ })
      await swatch.tap()
      const hue = panel.getByRole('slider', { name: 'Hue' })
      const cdp = await phone.newCDPSession(page)
      const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => cdp.send('Input.dispatchTouchEvent', {
        type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
      })
      // The thumb swipes up from the swatch until the Hue slider is mid-screen, and rests before it lifts (as below).
      // A scroll by script (`scrollIntoViewIfNeeded`) isn't the user's to use-prms' section spy, which, while the page
      // settles (slowly, in CI), puts `?p`'s heading back at the top: the slider would move between its measuring and
      // the touch
      const from = (await swatch.boundingBox())!
      const [sx, sy] = [from.x + from.width / 2, from.y + from.height / 2]
      const pre = (await hue.boundingBox())!
      const rise = pre.y + pre.height / 2 - page.viewportSize()!.height / 2
      await finger('touchStart', sx, sy)
      for (let k = 1; k <= 10; k++) await finger('touchMove', sx, sy - rise * k / 10)
      await page.waitForTimeout(250)
      await finger('touchMove', sx, sy - rise)
      await finger('touchEnd')
      const box = (await hue.boundingBox())!
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
      expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[role=slider]')?.ariaLabel, [x, y])).toBe('Hue')

      await finger('touchStart', x, y)
      for (let dx = 8; dx <= 80; dx += 8) await finger('touchMove', x + dx, y)
      // Mid-drag: the oldest year's bars are the picker's color, which isn't the one it started from
      await expect.poll(async () => {
        const hex = (await swatch.getAttribute('aria-label'))!.split(', ')[1]
        return [hex === '#5b63b0', (await endColors(page))[0] === hex]
      }).toEqual([false, true])
      // The finger settles on the color before it lifts. One lifted mid-motion flings (on Linux, as in CI), and
      // Chromium takes a tap soon after as the fling's stop, with no click: Undo, tapped next, would do nothing
      await page.waitForTimeout(250)
      await finger('touchMove', x + 80, y)
      await finger('touchEnd')

      await panel.getByRole('button', { name: 'Undo' }).tap()
      await expect.poll(() => mv(page)).toBeNull()
      await expect.poll(() => endColors(page)).toEqual(['#5b63b0', '#8189d6'])
      await phone.close()
    })

    test("on a phone, the dial tucks into an edge tab while the editor is under it; the tab opens it; it's back once the editor closes", async ({ browser }) => {
      const phone = await browser.newContext({ ...devices['Pixel 7'] })
      const page = await phone.newPage()
      await page.goto(path)
      const form = () => page.evaluate(() => document.documentElement.dataset.speedDialForm)
      const container = plot(page, 'monthly')
      await container.scrollIntoViewIfNeeded()
      await expect.poll(form).toBe('fab')
      const swatch = container.getByRole('button', { name: 'Year colors', exact: true })
      await swatch.tap()
      const panel = container.locator('.year-ramp-panel')
      // The editor's bottom at the screen's, under the dial
      await panel.evaluate(el => scrollBy(0, el.getBoundingClientRect().bottom - innerHeight + 4))
      await expect.poll(form).toBe('tab')
      // The bar's last stop, beside the tab, still takes a tap there
      const last = panel.getByRole('slider', { name: /^Stop 2 of 2,/ })
      const box = (await last.boundingBox())!
      const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.getAttribute('aria-label'), [box.x + box.width / 2, box.y + box.height / 2])
      expect(hit).toBe(await last.getAttribute('aria-label'))

      const tab = page.locator('button.kbd-speed-dial-tab')
      // The tucked dial takes taps only on its tab: just left of it is the page. (Once the tab has slid in.)
      await tab.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
      const tabBox = (await tab.boundingBox())!
      const left = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.kbd-speed-dial'), [tabBox.x - 10, tabBox.y + tabBox.height / 2])
      expect(left).toBe(false)
      await tab.tap()
      await expect(tab).toHaveAttribute('aria-expanded', 'true')
      // A tap shows no tip
      await expect(page.getByRole('tooltip')).toHaveCount(0)
      // Again: the open menu starts above the tab, so its whole square still closes it
      await tab.tap()
      await expect(tab).toHaveAttribute('aria-expanded', 'false')
      await swatch.tap()
      await expect(panel).toHaveCount(0)
      await expect.poll(form).toBe('fab')
      await expect(tab).toHaveCount(0)
      await phone.close()
    })

    test("the swatch's tip shows on a mouse's hover, not on a tap (which opens the editor)", async ({ page, browser }) => {
      const tip = 'Year colors: a preset, or your own along a bar'
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(path)
      const swatch = plot(page, 'monthly').getByRole('button', { name: 'Year colors', exact: true })
      // Hovers again if the plots above, still rendering, push the button out from under the pointer
      await expect(async () => {
        await swatch.hover()
        await expect(page.locator('.tk-tip')).toHaveText([tip], { timeout: 1000 })
      }).toPass()

      const phone = await browser.newContext({ ...devices['Pixel 7'] })
      const tapped = await phone.newPage()
      await tapped.goto(path)
      const button = plot(tapped, 'monthly').getByRole('button', { name: 'Year colors', exact: true })
      await button.tap()
      await expect(button).toHaveAttribute('aria-expanded', 'true')
      // Past the tip's open delay
      await tapped.waitForTimeout(1000)
      await expect(tapped.locator('.tk-tip')).toHaveCount(0)
      await phone.close()
    })
  })
}
