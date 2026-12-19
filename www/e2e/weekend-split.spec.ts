import { test, expect, Page, Locator } from '@playwright/test'

/**
 * The WEEKEND | SAT · SUN toggles, by day type: draw Saturday and Sunday as their own series instead of one "Weekend".
 * - Hourly (`?hw`), in 24h: the week axis always splits them; other views average the day types together, so the toggle
 *   shows only where it changes something.
 * - Rides (`?rw`), by day type (`?g=d`).
 * Either shows only with both weekend days selected in the shared Day Types picker (`?d=`).
 */

/** A plot's container (its H2 id sits on an inner `<span>`). */
function plot(page: Page, id: 'hourly' | 'rides'): Locator {
  return page.locator(`xpath=(//*[@id='${id}']/ancestor::div[contains(@class, 'plot-container')])[1]`)
}

async function legend(page: Page, id: 'hourly' | 'rides' = 'hourly'): Promise<string[]> {
  const names = plot(page, id).locator('.legend .traces .legendtext')
  await names.first().waitFor({ timeout: 20_000 })
  return (await names.allTextContents()).map(n => n.trim())
}

const toggle = (page: Page, name: 'Weekend' | 'Sat · Sun', id: 'hourly' | 'rides' = 'hourly') =>
  plot(page, id).getByRole('button', { name, exact: true })

const HW = /[?&]hw(&|$)/
const RW = /[?&]rw(&|$)/

test.describe('hourly weekend split (`?hw`)', () => {
  test('24h by day type: SAT · SUN splits Weekend into Saturday and Sunday; WEEKEND merges them back', async ({ page }) => {
    await page.goto('/?hg=d')
    expect(await legend(page)).toEqual(['Weekday', 'Weekend'])

    await toggle(page, 'Sat · Sun').click()
    await expect(page).toHaveURL(HW)
    await expect.poll(() => legend(page)).toEqual(['Weekday', 'Saturday', 'Sunday'])

    await toggle(page, 'Weekend').click()
    await expect(page).not.toHaveURL(HW)
    await expect.poll(() => legend(page)).toEqual(['Weekday', 'Weekend'])
  })

  test('only where it applies: not on the week axis, by direction, or without the weekend', async ({ page }) => {
    const counts: Record<string, number> = {}
    for (const q of ['/?hg=d&hx=w&hw', '/?hg=r&hw', '/?hg=d&d=wh&hw']) {
      await page.goto(q)
      await legend(page)
      counts[q] = await toggle(page, 'Sat · Sun').count()
    }
    expect(counts).toEqual({ '/?hg=d&hx=w&hw': 0, '/?hg=r&hw': 0, '/?hg=d&d=wh&hw': 0 })
    // `?hw` without the weekend selected (`d=wh`: weekday + holiday) draws the plain view.
    expect(await legend(page)).toEqual(['Weekday', 'Holiday'])
  })
})

test.describe('rides weekend split (`?rw`)', () => {
  test('by day type: SAT · SUN splits Weekend into Saturday and Sunday; WEEKEND merges them back', async ({ page }) => {
    await page.goto('/?g=d')
    expect(await legend(page, 'rides')).toEqual(['Weekday', 'Weekend'])

    await toggle(page, 'Sat · Sun', 'rides').click()
    await expect(page).toHaveURL(RW)
    await expect.poll(() => legend(page, 'rides')).toEqual(['Weekday', 'Saturday', 'Sunday'])

    await toggle(page, 'Weekend', 'rides').click()
    await expect(page).not.toHaveURL(RW)
    await expect.poll(() => legend(page, 'rides')).toEqual(['Weekday', 'Weekend'])
  })

  test('one weekend day picked (`?d=ws`): no toggle, and its own series', async ({ page }) => {
    await page.goto('/?g=d&d=ws&rw')
    expect(await legend(page, 'rides')).toEqual(['Weekday', 'Saturday'])
    expect(await toggle(page, 'Sat · Sun', 'rides').count()).toBe(0)
  })
})
