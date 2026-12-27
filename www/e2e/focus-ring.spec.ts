import { test, expect, type Locator, type Page } from '@playwright/test'

const outlineStyle = (el: Locator) => el.evaluate(e => getComputedStyle(e).outlineStyle)

/** `ring`'s outline after a click on `target`, then after keyboard focus (Tab away and back). A radio's ring is on its
 *  label (`tk-toggle`'s `.tk-tg-option`); a button's on itself. */
async function outlines(page: Page, target: Locator, ring: Locator = target): Promise<[string, string]> {
  await target.click()
  await expect(target).toBeFocused()
  const clicked = await outlineStyle(ring)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(target).toBeFocused()
  return [clicked, await outlineStyle(ring)]
}

test.describe('Focus ring', () => {
  // A clicked control keeps focus, but only keyboard focus (`:focus-visible`) should ring it.
  test('rings controls focused by keyboard, not by click', async ({ page }) => {
    await page.goto('/station/grove-street')
    const notes = await outlines(page, page.getByRole('button', { name: 'Notes', exact: true }))
    // The hourly plot's mode icons, in its controls row
    await page.goto('/?p=h')
    const hourly = page.locator(`xpath=(//*[@id='hourly']/ancestor::div[contains(@class, 'plot-container')])[1]`)
    const stack = hourly.locator('.plot-toggles .mode-toggle').getByRole('radio', { name: 'Stacked', exact: true })
    await stack.waitFor({ timeout: 20_000 })
    const mode = await outlines(page, stack, stack.locator('xpath=ancestor::label[1]'))
    // Both are tk-toggle's (`ToggleButton`, `Toggle`), whose keyboard ring is a solid outline
    expect({ notes, mode }).toEqual({ notes: ['none', 'solid'], mode: ['none', 'solid'] })
  })
})
