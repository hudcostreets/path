import { test, expect, type Locator } from '@playwright/test'

/** Vertical center of `el`'s box, to the pixel. */
async function centerY(el: Locator): Promise<number> {
  const box = await el.boundingBox()
  if (!box) throw new Error('element has no box')
  return Math.round(box.y + box.height / 2)
}

test.describe('SpeedDial tooltips', () => {
  // Moving between buttons keeps one tooltip mounted and swaps its anchor; it must follow the new button.
  test('each tooltip sits level with the button the pointer moved to', async ({ page }) => {
    await page.goto('/')
    const dial = page.locator('.kbd-speed-dial')
    const tip = page.getByRole('tooltip')
    // Each button's label, and its tip: the label, with the hotkey of the action it runs, as use-kbd shows it on this
    // platform
    const mac = await page.evaluate(() => /Mac/.test(navigator.userAgent))
    const [meta, shift] = mac ? ['⌘', '⇧'] : ['Win+', 'Shift+']
    const buttons: [string, string][] = [
      ['Open command palette', `Open command palette (${meta}K)`],
      ['Shortcuts', 'Shortcuts (?)'],
      ['Theme: Dark, click to cycle', `Theme: Dark, click to cycle (${shift}T)`],
      ['Show button text', `Show button text (${shift}I)`],
      ['Hudson County Complete Streets', 'Hudson County Complete Streets'],
      ['GitHub', 'GitHub'],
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
})
