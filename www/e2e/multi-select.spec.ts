import { test, expect, Page, Locator } from '@playwright/test'

/**
 * `MultiSelect` (src/MultiSelect.tsx), through the rides plot's pickers: the Day Types picker's nested Weekend group
 * (Saturday and Sunday under its checkbox), and the Stations picker's overlapping Lines / Regions sections.
 */

function picker(page: Page, summary: RegExp): Locator {
  return page.locator(`xpath=(//*[@id='rides']/ancestor::div[contains(@class, 'plot-container')])[1]`)
    .locator('.station-dropdown')
    .filter({ has: page.locator('summary', { hasText: summary }) })
}

type State = 'on' | 'off' | 'some'

/** Each row's checkbox, by label: checked, unchecked, or indeterminate (a partly selected group). */
async function rows(dropdown: Locator): Promise<Record<string, State>> {
  return dropdown.locator('.dropdown-row').evaluateAll(els => Object.fromEntries(els.map(el => {
    const input = el.querySelector('input')!
    const state = input.indeterminate ? 'some' : input.checked ? 'on' : 'off'
    return [el.querySelector('label')!.textContent!.trim(), state]
  })))
}

const only = (dropdown: Locator, label: string) =>
  dropdown.locator('.dropdown-row').filter({ has: dropdown.page().getByLabel(label, { exact: true }) }).locator('.solo-link')

const d = (page: Page) => new URL(page.url()).searchParams.get('d')

test.describe('MultiSelect', () => {
  test('nested group: Weekend over Saturday and Sunday, tri-state', async ({ page }) => {
    await page.goto('/?g=d')
    const days = picker(page, /Day Types/)
    await days.locator('summary').click()
    expect(await rows(days)).toEqual({ Weekday: 'on', Weekend: 'on', Saturday: 'on', Sunday: 'on', Holiday: 'off' })
    // Rows in list order: the group where its first member would be, its members indented under it.
    expect(await days.locator('.dropdown-row').evaluateAll(els => els.map(el => [el.textContent!.replace('only', '').trim(), el.classList.contains('nested')])))
      .toEqual([['Weekday', false], ['Weekend', false], ['Saturday', true], ['Sunday', true], ['Holiday', false]])

    await days.getByLabel('Sunday', { exact: true }).uncheck()
    await expect.poll(() => d(page)).toBe('ws')
    expect(await rows(days)).toEqual({ Weekday: 'on', Weekend: 'some', Saturday: 'on', Sunday: 'off', Holiday: 'off' })

    // A partly selected group's checkbox completes it.
    await days.getByLabel('Weekend', { exact: true }).click()
    await expect.poll(() => d(page)).toBe(null)
    expect(await rows(days)).toEqual({ Weekday: 'on', Weekend: 'on', Saturday: 'on', Sunday: 'on', Holiday: 'off' })

    await only(days, 'Weekend').click()
    await expect.poll(() => d(page)).toBe('e')
    expect(await rows(days)).toEqual({ Weekday: 'off', Weekend: 'on', Saturday: 'on', Sunday: 'on', Holiday: 'off' })

    await days.getByLabel('Select All').check()
    await expect.poll(() => d(page)).toBe('weh')
    await expect(days.locator('summary')).toHaveText('All Day Types')
  })

  test('overlapping group sections: a line selects its stations, regions show partly', async ({ page }) => {
    await page.goto('/')
    const stations = picker(page, /Stations/)
    await stations.locator('summary').click()
    expect(await stations.locator('.group-heading').allTextContents()).toEqual(['Lines', 'Regions', 'Stations'])

    await only(stations, 'HOB–33').click()
    const groups = Object.fromEntries(Object.entries(await rows(stations)).filter(([k]) => ['NWK–WTC', 'JSQ–33', 'HOB–33', 'HOB–WTC', 'New York', 'New Jersey'].includes(k)))
    expect(groups).toEqual({
      'NWK–WTC': 'off',
      'JSQ–33': 'some',
      'HOB–33': 'on',
      'HOB–WTC': 'some',
      'New York': 'some',
      'New Jersey': 'some',
    })
    await expect(stations.locator('summary')).toHaveText('6 Stations')
  })
})
