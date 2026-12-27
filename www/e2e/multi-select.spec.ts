import { test, expect, Page, Locator } from '@playwright/test'

/**
 * `tk-multi-select`'s `MultiSelect`, through the rides plot's pickers: the Day Types picker's nested Weekend group
 * (Saturday and Sunday under its checkbox), the Stations picker's overlapping Lines / Regions sections, the keyboard,
 * and what unchecking the last item does in each picker (`empty`).
 */

/** A picker's button, in the rides plot. Its name starts with the picker's `label`. */
function button(page: Page, label: string): Locator {
  return page.locator(`xpath=(//*[@id='rides']/ancestor::div[contains(@class, 'plot-container')])[1]`)
    .getByRole('button', { name: new RegExp(`^${label}: `) })
}

/** The open list: a dialog in a portal, outside the plot. */
const list = (page: Page, label: string) => page.getByRole('dialog', { name: label })

async function open(page: Page, label: string): Promise<Locator> {
  await button(page, label).click()
  await expect(list(page, label)).toBeVisible()
  return list(page, label)
}

type State = 'on' | 'off' | 'some'

/** An item's row: not the "All …" checkbox at the top, which is a row too (`.tk-ms-all`) */
const ROW = '.tk-ms-row:not(.tk-ms-all)'

/** Each row's checkbox, by label: checked, unchecked, or indeterminate (a partly selected group). */
async function rows(dropdown: Locator): Promise<Record<string, State>> {
  return dropdown.locator(ROW).evaluateAll(els => Object.fromEntries(els.map(el => {
    const input = el.querySelector('input')!
    const state = input.indeterminate ? 'some' : input.checked ? 'on' : 'off'
    return [el.querySelector('label')!.textContent!.trim(), state]
  })))
}

const only = (dropdown: Locator, label: string) => dropdown.getByRole('button', { name: `Only ${label}`, exact: true })

const param = (page: Page, key: string) => new URL(page.url()).searchParams.get(key)

test.describe('MultiSelect', () => {
  test('nested group: Weekend over Saturday and Sunday, tri-state', async ({ page }) => {
    await page.goto('/?g=d')
    const days = await open(page, 'Day Types')
    expect(await rows(days)).toEqual({ Weekday: 'on', Weekend: 'on', Saturday: 'on', Sunday: 'on', Holiday: 'off' })
    // Rows in list order: the group where its first member would be, its members indented under it.
    expect(await days.locator(ROW).evaluateAll(els => els.map(el => [el.querySelector('label')!.textContent, el.hasAttribute('data-nested')])))
      .toEqual([['Weekday', false], ['Weekend', false], ['Saturday', true], ['Sunday', true], ['Holiday', false]])

    await days.getByLabel('Sunday', { exact: true }).uncheck()
    await expect.poll(() => param(page, 'd')).toBe('ws')
    expect(await rows(days)).toEqual({ Weekday: 'on', Weekend: 'some', Saturday: 'on', Sunday: 'off', Holiday: 'off' })

    // A partly selected group's checkbox completes it.
    await days.getByLabel('Weekend', { exact: true }).click()
    await expect.poll(() => param(page, 'd')).toBe(null)
    expect(await rows(days)).toEqual({ Weekday: 'on', Weekend: 'on', Saturday: 'on', Sunday: 'on', Holiday: 'off' })

    await only(days, 'Weekend').click()
    await expect.poll(() => param(page, 'd')).toBe('e')
    expect(await rows(days)).toEqual({ Weekday: 'off', Weekend: 'on', Saturday: 'on', Sunday: 'on', Holiday: 'off' })

    await days.getByLabel('All Day Types').check()
    await expect.poll(() => param(page, 'd')).toBe('weh')
    await expect(button(page, 'Day Types')).toHaveAccessibleName('Day Types: All Day Types')
  })

  test('overlapping group sections: a line selects its stations, regions show partly', async ({ page }) => {
    await page.goto('/')
    const stations = await open(page, 'Stations')
    expect(await stations.locator('.tk-ms-heading').allTextContents()).toEqual(['Lines', 'Regions', 'Stations'])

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
    await expect(button(page, 'Stations')).toHaveAccessibleName('Stations: 6 Stations')
  })

  test('keyboard: focus moves into the list, Tab reaches "only", Escape closes and refocuses the button', async ({ page }) => {
    await page.goto('/')
    await button(page, 'Day Types').focus()
    await page.keyboard.press('Enter')
    const days = list(page, 'Day Types')
    await expect(days.getByLabel('All Day Types')).toBeFocused()

    // Each row's checkbox, then its "only": Weekday, Weekend, Saturday, Sunday, Holiday.
    for (let i = 0; i < 10; i++) await page.keyboard.press('Tab')
    await expect(only(days, 'Holiday')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect.poll(() => param(page, 'd')).toBe('h')
    expect(await rows(days)).toEqual({ Weekday: 'off', Weekend: 'off', Saturday: 'off', Sunday: 'off', Holiday: 'on' })

    await page.keyboard.press('Escape')
    await expect(days).toBeHidden()
    await expect(button(page, 'Day Types')).toBeFocused()
    await expect(button(page, 'Day Types')).toHaveAccessibleName('Day Types: Holiday')
  })

  // One station is a pinned trace, which pltly unpins on a click outside `[data-pltly-keep-pin]`; the list's portal
  // is marked too, so the click applies to the pinned selection, not to all of them.
  test('a click in the list keeps a pinned station', async ({ page }) => {
    await page.goto('/')
    const stations = await open(page, 'Stations')
    await only(stations, 'Christopher Street').click()
    await expect.poll(() => param(page, 's')).toBe('c')
    await stations.getByLabel('9th Street', { exact: true }).check()
    await expect.poll(() => param(page, 's')).toBe('c9')
    await expect(button(page, 'Stations')).toHaveAccessibleName('Stations: 2 Stations')
  })

  test('unchecking the last station selects them all again', async ({ page }) => {
    await page.goto('/?s=c')
    const stations = await open(page, 'Stations')
    await expect(stations.getByLabel('All Stations')).toBeEnabled()
    // `click`, not `uncheck`: it ends checked, along with the rest, which `uncheck` reports as a failure.
    await stations.getByLabel('Christopher Street', { exact: true }).click()
    await expect.poll(() => param(page, 's')).toBe(null)
    await expect(button(page, 'Stations')).toHaveAccessibleName('Stations: All Stations')
    // Everything's selected, and there's no "none" to uncheck to.
    await expect(stations.getByLabel('All Stations')).toBeChecked()
    await expect(stations.getByLabel('All Stations')).toBeDisabled()
  })

  test("the last day type can't be unchecked", async ({ page }) => {
    await page.goto('/?d=h')
    const days = await open(page, 'Day Types')
    expect(await days.getByRole('checkbox').evaluateAll(els => els.map(el => [
      el.closest('label')!.textContent,
      (el as HTMLInputElement).checked,
      (el as HTMLInputElement).disabled,
    ]))).toEqual([
      ['All Day Types', false, false],
      ['Weekday', false, false],
      ['Weekend', false, false],
      ['Saturday', false, false],
      ['Sunday', false, false],
      ['Holiday', true, true],
    ])
  })

  test('baseline disruptions: excluding none is allowed, and notes outside the baseline stay excluded', async ({ page }) => {
    await page.goto('/?m=p')
    await expect(button(page, 'Disruptions')).toHaveAccessibleName('Disruptions: 2/2 disruptions excluded')
    const notes = await open(page, 'Disruptions')
    expect(await rows(notes)).toEqual({
      "4. 33rd St line closed weekends (PTC) (Jul '18 – Oct '18)": 'on',
      "5. WTC closed most weekends (Jan '19 – Dec '20)": 'on',
    })

    // Notes 1–3 (`s`, `e`, `u`) predate the 2017–2019 baseline; unchecking 4 and 5 keeps them.
    await notes.getByLabel('All Disruptions').uncheck()
    await expect.poll(() => param(page, 'x')).toBe('seu')
    await expect(button(page, 'Disruptions')).toHaveAccessibleName('Disruptions: 0/2 disruptions excluded')

    await only(notes, "5. WTC closed most weekends (Jan '19 – Dec '20)").click()
    await expect.poll(() => param(page, 'x')).toBe('seuw')
    expect(await rows(notes)).toEqual({
      "4. 33rd St line closed weekends (PTC) (Jul '18 – Oct '18)": 'off',
      "5. WTC closed most weekends (Jan '19 – Dec '20)": 'on',
    })

    await notes.getByLabel('All Disruptions').check()
    await expect.poll(() => param(page, 'x')).toBe(null)
    await expect(button(page, 'Disruptions')).toHaveAccessibleName('Disruptions: 2/2 disruptions excluded')
  })
})
