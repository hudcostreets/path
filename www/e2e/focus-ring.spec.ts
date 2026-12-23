import { test, expect, type Locator, type Page } from '@playwright/test'

const outlineStyle = (el: Locator) => el.evaluate(e => getComputedStyle(e).outlineStyle)

/** `btn`'s outline after a click, then after keyboard focus (Tab away and back). */
async function outlines(page: Page, btn: Locator): Promise<[string, string]> {
  await btn.click()
  await expect(btn).toBeFocused()
  const clicked = await outlineStyle(btn)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(btn).toBeFocused()
  return [clicked, await outlineStyle(btn)]
}

test.describe('Focus ring', () => {
  // A clicked button keeps focus, but only keyboard focus (`:focus-visible`) should ring it.
  test('rings buttons focused by keyboard, not by click', async ({ page }) => {
    await page.goto('/station/grove-street')
    const notes = await outlines(page, page.getByRole('button', { name: 'Notes', exact: true }))
    // The hourly plot's mode icons, under its legend (wide screens only).
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/?p=h')
    const stack = page.locator('.under-legend .mode-toggle button[aria-label="Stacked bars"]').first()
    await stack.waitFor({ timeout: 20_000 })
    const mode = await outlines(page, stack)
    expect({ notes, mode }).toEqual({ notes: ['none', 'auto'], mode: ['none', 'auto'] })
  })
})
