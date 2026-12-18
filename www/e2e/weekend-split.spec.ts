import { test, expect, Page, Locator } from '@playwright/test'

/**
 * The hourly plot's WEEKEND | SAT · SUN toggle (`?hw`): in 24h BY DAY TYPE, draws Saturday and Sunday as their own
 * series instead of one "Weekend". The week axis always splits them; other views average the day types together, so
 * the toggle shows only where it changes something.
 */

/** The hourly plot's container (its H2 id sits on an inner `<span>`). */
function hourly(page: Page): Locator {
  return page.locator(`xpath=(//*[@id='hourly']/ancestor::div[contains(@class, 'plot-container')])[1]`)
}

async function legend(page: Page): Promise<string[]> {
  const names = hourly(page).locator('.legend .traces .legendtext')
  await names.first().waitFor({ timeout: 20_000 })
  return (await names.allTextContents()).map(n => n.trim())
}

const toggle = (page: Page, name: 'Weekend' | 'Sat · Sun') =>
  hourly(page).getByRole('button', { name, exact: true })

const HW = /[?&]hw(&|$)/

test.describe('hourly weekend split (`?hw`)', () => {
  test('24h by day type: SAT · SUN splits Weekend into Saturday and Sunday; WEEKEND merges them back', async ({ page }) => {
    await page.goto('/?hg=d')
    expect(await legend(page)).toEqual(['Weekend', 'Weekday'])

    await toggle(page, 'Sat · Sun').click()
    await expect(page).toHaveURL(HW)
    await expect.poll(() => legend(page)).toEqual(['Sunday', 'Saturday', 'Weekday'])

    await toggle(page, 'Weekend').click()
    await expect(page).not.toHaveURL(HW)
    await expect.poll(() => legend(page)).toEqual(['Weekend', 'Weekday'])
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
    expect(await legend(page)).toEqual(['Holiday', 'Weekday'])
  })
})
