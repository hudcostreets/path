import { test, expect, type Locator, type Page } from '@playwright/test'

/** Vertical center of `el`'s box, to the pixel. */
async function centerY(el: Locator): Promise<number> {
  const box = await el.boundingBox()
  if (!box) throw new Error('element has no box')
  return Math.round(box.y + box.height / 2)
}

/** How use-kbd writes ⌘/Ctrl (its `mod`) and Shift in a hotkey on this platform: CI's Linux, "Ctrl+K", "Shift+T"; a
 *  Mac, "⌘K", "⇧T". */
async function keys(page: Page): Promise<{ mod: string, shift: string }> {
  const mac = await page.evaluate(() => /Mac/.test(navigator.userAgent))
  return mac ? { mod: '⌘', shift: '⇧' } : { mod: 'Ctrl+', shift: 'Shift+' }
}

test.describe('SpeedDial tooltips', () => {
  // Moving between buttons keeps one tooltip mounted and swaps its anchor; it must follow the new button.
  test('each tooltip sits level with the button the pointer moved to', async ({ page }) => {
    await page.goto('/')
    const dial = page.locator('.kbd-speed-dial')
    const tip = page.getByRole('tooltip')
    // Each button's label, and its tip: the label, with the hotkey of the action it runs, as use-kbd shows it on this
    // platform
    const { mod, shift } = await keys(page)
    const buttons: [string, string][] = [
      ['Open command palette', `Open command palette (${mod}K)`],
      ['Shortcuts', 'Shortcuts (?)'],
      ['Theme: Dark, click to cycle', `Theme: Dark, click to cycle (${shift}T)`],
      ['Show button text', `Show button text (${shift}I)`],
      ['Hudson County Complete Streets', 'Hudson County Complete Streets'],
      ['GitHub', 'GitHub'],
      ['Hide search button', 'Hide search button'],
      ['Shortcuts', 'Shortcuts (?)'],
    ]
    const offsets: [string, number][] = []
    for (const [label, text] of buttons) {
      const btn = dial.getByLabel(label, { exact: true })
      await btn.hover()
      await expect(tip).toHaveText(text)
      offsets.push([label, await centerY(tip) - await centerY(btn)])
    }
    expect(offsets).toEqual(buttons.map(([label]) => [label, 0]))
  })

  test("a click that changes a button's label changes its open tip too", async ({ page }) => {
    await page.goto('/')
    const { shift } = await keys(page)
    const dial = page.locator('.kbd-speed-dial')
    const tip = page.getByRole('tooltip')
    const theme = dial.getByLabel(/^Theme: /)
    await dial.getByLabel('Open command palette', { exact: true }).hover()
    await theme.hover()
    await expect(tip).toHaveText(`Theme: Dark, click to cycle (${shift}T)`)
    await theme.click()
    await expect(theme).toHaveAttribute('aria-label', 'Theme: Light, click to cycle')
    await expect(tip).toHaveText(`Theme: Light, click to cycle (${shift}T)`)
  })
})

test.describe('SpeedDial hidden', () => {
  // A hidden dial leaves a tab at the screen's edge, its only way back: a caret, which reads as something to pull out
  test('"Hide search button" leaves a caret tab, whose menu brings the dial back', async ({ page }) => {
    await page.goto('/')
    const dial = page.locator('.kbd-speed-dial')
    const stored = () => page.evaluate(() => localStorage.getItem('use-kbd-speed-dial'))
    await dial.locator('.kbd-speed-dial-primary').hover()
    await dial.getByRole('menuitem', { name: 'Hide search button', exact: true }).click()
    await expect(dial).toHaveClass(/\bkbd-speed-dial-tucked\b/)
    expect(await stored()).toEqual('{"hidden":true}')

    const tab = dial.locator('.kbd-speed-dial-tab')
    await expect(tab).toHaveAccessibleName('Search and actions')
    // Its slide-in, done, before measuring
    await tab.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(a => a.finished)))
    const handle = tab.locator('.kbd-speed-dial-tab-handle')
    const { innerWidth } = await page.evaluate(() => ({ innerWidth: window.innerWidth }))
    expect(await handle.evaluate(el => {
      const { right, width, height } = el.getBoundingClientRect()
      return { cls: el.className, right, width, height }
    })).toEqual({ cls: 'kbd-speed-dial-tab-handle kbd-speed-dial-tab-caret', right: innerWidth, width: 20, height: 36 })

    await tab.click()
    expect(await dial.getByRole('menuitem').evaluateAll(els => els.map(el => el.getAttribute('aria-label')))).toEqual([
      'Open command palette',
      'Shortcuts',
      'Theme: Dark, click to cycle',
      'Show button text',
      'PATH trains, live',
      'Hudson County Complete Streets',
      'GitHub',
      'Show search button',
    ])
    await dial.getByRole('menuitem', { name: 'Show search button', exact: true }).click()
    await expect(dial).not.toHaveClass(/\bkbd-speed-dial-tucked\b/)
    await expect(dial.locator('.kbd-speed-dial-primary')).toBeVisible()
    expect(await stored()).toEqual(null)
  })
})

// path's dark theme, whatever the OS's mode: the page's buttons are themed, but the dial's draw their own states, so its
// buttons and links look alike
for (const colorScheme of ['dark', 'light'] as const) {
  test.describe(`SpeedDial colors, with the OS ${colorScheme}`, () => {
    test.use({ colorScheme })
    test("the dial's buttons and links share one fill and outline", async ({ page }) => {
      await page.goto('/')
      const dial = page.locator('.kbd-speed-dial')
      await dial.locator('.kbd-speed-dial-primary').hover()
      const items = dial.getByRole('menuitem')
      await expect(items).toHaveCount(7)
      const colors = await dial.evaluate(d => [d.querySelector('.kbd-speed-dial-primary')!, ...d.querySelectorAll('[role=menuitem]')].map(el => {
        const { backgroundColor, borderColor } = getComputedStyle(el)
        return [el.getAttribute('aria-label'), `${backgroundColor} / ${borderColor}`]
      }))
      const fill = 'rgb(58, 58, 90) / rgb(107, 114, 128)'
      expect(colors).toEqual([
        'Open command palette',
        'Shortcuts',
        'Theme: Dark, click to cycle',
        'Show button text',
        'PATH trains, live',
        'Hudson County Complete Streets',
        'GitHub',
        'Hide search button',
      ].map(label => [label, fill]))
    })
  })
}
