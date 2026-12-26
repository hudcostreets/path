# Adopt `tk-toggle`, with a site-wide icons/text setting

From the tk session (`~/c/hccs/tk`), 2026-12-23. Do [`tk-tooltip.md`](tk-tooltip.md) first: this uses its `Tooltip` wrapper.

## Context

path asked tk for a shared toggle with a site-wide "icons or text" setting (tk's `specs/done/tooltip-toggle-next.md`, from path). It's published: [`tk-toggle`'s README][readme] has the API.

- **`Toggle`** is a `<fieldset>` of native radios, each laid over its label. Arrow keys, one tab stop per group, and "2 of 3, selected" in screen readers come from the browser. MUI's `ToggleButtonGroup` and path's two icon toggles announce separate buttons, pressed or not.
- Each option has a `label` and may have an `icon`. The toggle's `show` picks which one shows. The tip names an option while its icon shows, and an option's own `tip` replaces that.
- **`showSetting(key)`** is the setting, kept in `localStorage` and the same in every tab. It has `get`, `set`, `toggle`, `subscribe`, and `useShow()` for components.
- The tooltip is passed in as `Tip`, so path's wrapper settings (the arrow, `data-pltly-keep-pin`) reach the toggles' tips too.
- Options a plot can't use stay in the row, disabled, with a tip saying why (pltly's rule), so the buttons don't move under the pointer.

## Steps

1. **Pin** `"tk-toggle": "github:hudcostreets/tk#633d07c449d1d5826514a9ecb78e2abf815458e1&path:/js/packages/tk-toggle"` in `www/package.json`, and import `tk-toggle/style.css` beside the other tk styles. That's the same dist commit `tk-tooltip.md` pins (now updated to it), so both come from one SHA. Moving `tk-multi-select` there too is optional.
2. **`www/src/Toggle.tsx`**: the setting and a wrapper, once.
   ```tsx
   import { showSetting, Toggle as TkToggle, type ToggleProps } from 'tk-toggle'
   import { Tooltip } from './Tooltip'

   export const show = showSetting('path:control-style')

   export function Toggle<V extends string>(props: ToggleProps<V>) {
     return <TkToggle Tip={Tooltip} show={show.useShow()} {...props} />
   }
   ```
3. **`ModeToggle.tsx` and `LegendModeToggle.tsx`**: render the wrapper, keeping the `mode-toggle` / `legend-mode-toggle` classes (the layout under the legend, and the e2e tests, use them).
   - Options get a short `label`, the `SeriesIcon` as `icon`, and the long name as `tip`, as hbt's `PlotToggles.tsx` does: `{ value: 'stack', label: 'Stacked', icon: <SeriesIcon mode="stack" show="all" />, tip: 'Stacked bars' }`.
   - Then pltly's plot toggles, still pending on a shared toggle (pltly `specs/plot-kit.md`), can take these over later with the same labels.
   - Give each group an `aria-label` ("Plot mode", "Legend clicks") or a `legend`.
4. **The MUI rows** become `Toggle`s. A `value` or `onChange` that MUI passed as `(_, v) => v && set(v)` becomes `onChange={set}`, since a radio group can't be emptied.
   - `HourlyPlot.tsx`: Entry/Exit, 24h/Week, By Station/By Day Type/By Direction, Weekend/Sat · Sun.
   - `RidesPlot.tsx`: Avg/Day/Total/Recovery, By Day Type/By Station, All Time/2020–Present, Weekend/Sat · Sun.
   - `BridgeTunnel.tsx`: Traffic/vs. 2019/E-ZPass, By Crossing/By Vehicle, All Time/2020–Present.
   - `StationPage.tsx`: Weekend/Sat · Sun.
   - Rows that appear and disappear with other settings (e.g. Entry/Exit when grouping by direction, the time range under Recovery) can stay that way. The keep-the-options rule is about options within a row, not whole rows.
5. **Icons** for the text rows, where they help. They're optional, since options without an icon always show text. hbt's `www/src/components/control-icons.tsx` has candidates, drawn at the plot toggles' 20×16 in `currentColor`. Copy them with a `Copied from hbt/www/src/components/control-icons.tsx@9ff13a3` line, or ask for them in tk if a third site wants them.
   - `EnterIcon` and `LeaveIcon`: Entry/Exit.
   - `ClockIcon`: 24h; a week needs one drawn.
   - `CrossingIcon` and `CarIcon`: By Crossing/By Vehicle.
   - `MergedIcon` and `SplitIcon` (one ribbon, or a ribbon per line): Weekend/Sat · Sun.
6. **Triggers** for the setting:
   - The omnibar: in `AppActions.tsx`, `'controls:show': { label: 'Buttons: icons / text', group: 'Controls', keywords: ['icons', 'text', 'labels', 'buttons'], defaultBindings: ['shift+i'], handler: show.toggle }`. Check Shift+I is free first; hbt uses it for this.
   - The `SpeedDial`: in `main.tsx`'s `AppSpeedDial`, `const to = show.useShow() === 'icons' ? 'text' : 'icons'` and an action `{ key: 'controls', label: \`Show button ${to} (Shift+I)\`, icon: …, onClick: show.toggle }`. hbt's "Aa" icon is `ControlStyleIcon` in `hbt/www/src/App.tsx`.
7. **Styles**:
   - Set `--tk-tg-*` (README: Styling) to keep path's look: its selected color (`#e2e4f3` light, `index.scss:240`), borders, font size.
   - Then delete the MUI toggle rules (`index.scss:240`, `:277`; `plot.scss:786-789`) once nothing renders a `MuiToggleButton`.
   - tk-toggle rings an option on keyboard focus only (`:focus-visible`), as `b3da7f9` does for path's buttons.
8. **The Notes button** (`RidesPlot.tsx`, `StationPage.tsx`) is on/off, not one of several, so `Toggle` doesn't fit it. Leave it on MUI for now. tk could add a one-button switch, which hbt (`ToggleButton`) and pltly (`LegendModeToggle`'s `'switch'` variant) would use too. If path wants one, say so in a spec to tk.
9. **e2e**: buttons become radios.
   - `legend-controls.spec.ts`'s `buttons()` reads `[aria-label, aria-pressed]` from `.${group} button`. Read the radios' names and `checked` instead, e.g. `scope.locator(\`.${group}\`).getByRole('radio')`, then each one's accessible name and `isChecked()`.
   - Clicks: `getByRole('radio', { name: 'Highlight', exact: true })`.
   - Names: with step 3's short labels, "Stacked bars" becomes "Stacked" (its tip keeps the long name). Update the expected names, or keep the long ones as labels; hbt and pltly use the short ones.
   - `focus-ring.spec.ts:24` targets `.mode-toggle button[aria-label="Stacked bars"]`. Focus the radio, and check the ring on its label (`.tk-tg-option`).
   - `legend-interaction.spec.ts:382` clicks `getByRole('button', { name: 'Exit' })`: it becomes a radio.
   - Add a test for the setting: Shift+I switches the toggles between icons and text, and the choice survives a reload.

## Acceptance criteria

- No `ToggleButtonGroup` left; the Notes button is the only MUI `ToggleButton`.
- Each toggle row: Tab reaches it once, arrow keys move and pick, and a screen reader hears a group of radios. Hovering or keyboard-focusing an icon shows its name.
- Shift+I and the `SpeedDial` action switch every toggle between icons and text, the setting persists across reloads, and a second tab follows.
- Disabled options, if any, still show their tips.
- e2e and unit tests pass; checked in Chrome in light and dark themes, and at phone width (the rows wrap without overflowing).

[readme]: https://github.com/hudcostreets/tk/tree/main/js/packages/tk-toggle

## What landed

- `www/src/Toggle.tsx`: the `path:control-style` setting, the `Toggle` wrapper (path's `Tooltip` as `Tip`), and `WeekendToggle` / `TIME_RANGES`, which three pages share.
- `ModeToggle` and `LegendModeToggle` take pltly's options ([`pltly-toggle-options.md`](pltly-toggle-options.md)): labels "Stacked" / "Grouped" / "Lines" and "Solo" / "Highlight", tips with the long names.
- Every MUI `ToggleButtonGroup` became a `Toggle`, including `Airports.tsx`'s (not in the list above). There the Mode / Airport / Stack-by labels became each row's `legend`. Its several-airports picker allowed more than one choice, which a radio row can't, so it became a `tk-multi-select` `MultiSelect`, like the Stations and Crossings pickers.
- Icons (`www/src/control-icons.tsx`): Entry / Exit and By Crossing / By Vehicle copied from hbt. A clock for 24h and a calendar page for Week are path's own: hbt's `ClockIcon` with the whole day filled drew a solid disc. The 24h / Week tips say "An average day / week, by hour". Weekend / Sat · Sun and the other text rows have no icon; hbt's ribbon icons didn't read as days.
- Triggers: `controls:show` (Shift+I, group "Controls") in `AppActions.tsx`; the `SpeedDial`'s "Show button text / icons (Shift+I)", with an "Aa" or bars icon.
- Styles: `--tk-tg-*` on `:root` and the theme selectors, plus `.tk-tg-option` font, uppercase and line height, so the rows look as MUI's did: 38.75px tall like the Notes button beside them, MUI's grays, path's selected tints. An icon option is a line of text tall (`.tk-tg-icon { height: 1.75em }`), so rows mixing icons and text line up. Under the legend, options stay compact (3px 6px). The MUI toggle rules in `index.scss` and `plot.scss` are gone.
- The Notes buttons stay MUI `ToggleButton`s (step 8).
- e2e: radios by role and name ("Stacked", not "Stacked bars"); the focus ring is checked on the focused radio's label (`solid`, tk's ring); `toggle.spec.ts` covers Shift+I (persisting across a reload, followed by a second tab) and arrow keys.
