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
    const labels = [
      'Open command palette',
      'Shortcuts',
      'Theme: Dark (click to cycle)',
      'Show button text (Shift+I)',
      'Hudson County Complete Streets',
      'GitHub',
      'Shortcuts',
    ]
    const offsets: [string, number][] = []
    for (const label of labels) {
      const btn = dial.getByLabel(label, { exact: true })
      await btn.hover()
      await expect(tip).toHaveText(label)
      offsets.push([label, await centerY(tip) - await centerY(btn)])
    }
    expect(offsets).toEqual(labels.map(label => [label, 0]))
  })
})
