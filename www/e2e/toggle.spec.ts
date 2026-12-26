import { test, expect, type Locator, type Page } from '@playwright/test'

/**
 * `tk-toggle` rows (`Toggle.tsx`): native radios, so one tab stop per row and arrow keys to move and pick; each option
 * shows its icon or its text by the site-wide setting (`path:control-style`), which Shift+I flips.
 */

/** The hourly plot's "Hours" row: 24h / Week, each with an icon. */
const hours = (page: Page): Locator => page.getByRole('group', { name: 'Hours' })

/** Each option's [name, shows its icon]. */
const options = (row: Locator) =>
  row.locator('.tk-tg-option').evaluateAll(ls => ls.map(l => [l.textContent, l.hasAttribute('data-icon')]))

test.describe('toggles', () => {
  test('Shift+I switches every toggle between icons and text; the choice survives a reload and reaches other tabs', async ({ page, context }) => {
    await page.goto('/?p=h')
    const row = hours(page)
    await row.waitFor()
    expect(await options(row)).toEqual([['24h', true], ['Week', true]])

    const other = await context.newPage()
    await other.goto('/station/grove-street')
    await hours(other).waitFor()

    await page.keyboard.press('Shift+I')
    expect(await options(row)).toEqual([['24h', false], ['Week', false]])
    expect(await page.locator('.tk-tg-option[data-icon]').count()).toBe(0)
    await expect.poll(() => options(hours(other))).toEqual([['24h', false], ['Week', false]])

    await page.reload()
    await hours(page).waitFor()
    expect(await options(hours(page))).toEqual([['24h', false], ['Week', false]])

    await page.keyboard.press('Shift+I')
    expect(await options(hours(page))).toEqual([['24h', true], ['Week', true]])
  })

  test('arrow keys move between a row\'s options and pick them', async ({ page }) => {
    await page.goto('/?p=h')
    // Once use-prms' section spy has parked `?p=h`'s heading and focused it: until then, the focus it gives the heading
    // at the end can take focus from a radio (it doesn't count keys in an input as the user taking over)
    await expect(page.locator('#hourly')).toHaveAttribute('data-section-target', '', { timeout: 20_000 })
    const day = hours(page).getByRole('radio', { name: '24h', exact: true })
    const week = hours(page).getByRole('radio', { name: 'Week', exact: true })
    await day.focus()
    await page.keyboard.press('ArrowRight')
    await expect(week).toBeFocused()
    await expect(week).toBeChecked()
    await expect(page).toHaveURL(/[?&]hx=w(&|$)/)
    await page.keyboard.press('ArrowLeft')
    await expect(day).toBeChecked()
    await expect(page).not.toHaveURL(/[?&]hx=/)
  })
})
