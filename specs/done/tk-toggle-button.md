# Notes buttons: tk-toggle's `ToggleButton`, and a repin to tk `274915c`

## Context

path's `specs/done/tk-toggle.md` step 8 left the Notes buttons (`RidesPlot.tsx`, `StationPage.tsx`) on MUI's `ToggleButton`, since `Toggle` is a row of options and Notes is one on/off button. It said tk could add a one-button switch, which hbt and pltly would use too. tk has added it: `ToggleButton`, in `tk-toggle`, in the same look as `Toggle`.

path last pinned tk at dist `f61e2c3` (path's `5ebd767`, local, not deployed). The newest dist is `274915c` (tk `33f7b45`). path's `specs/tk-og.md` pins the same dist, so one repin covers both specs; do this one first.

## Steps

1. Repin all three tk packages in `www/package.json` to `274915c`:
   `github:hudcostreets/tk#274915c&path:/js/packages/tk-multi-select` (and `tk-toggle`, `tk-tooltip`), then `pnpm install`. Edit `package.json` rather than running `pnpm add <url>`, which re-resolved unrelated packages in hbt's lockfile. Use the full sha if pnpm wants one (`git -C ~/c/hccs/tk rev-parse h/dist`). Then `rm -rf www/node_modules/.vite` and restart the dev server: Vite keeps serving its pre-bundle of the previous version.
2. Replace each Notes `ToggleButton` from MUI with tk's:
   ```tsx
   import { ToggleButton } from 'tk-toggle'
   <ToggleButton label="Notes" icon={<NotesIcon />} pressed={showNotes} onChange={setShowNotes} Tip={Tooltip} />
   ```
   It renders `<button type="button" aria-pressed class="tk-tg-button">`, following the same icons/text setting as the `Toggle`s (`show`, default `'icons'`). `tip` sets a tip other than the label. An `onClick` of path's own runs first, and `preventDefault()` there cancels the change.
3. Its height should match the `Toggle` rows beside it (38.75px today, from the `.tk-tg-option` rules in `done/tk-toggle.md`'s "What landed"). Check that in Chrome, and set `.tk-tg-button` padding to match if it's off.
4. When nothing renders a MUI `ToggleButton` any more, delete the remaining MUI toggle rules. If MUI's `ToggleButton` was the last thing using `@mui/material`'s toggle exports, drop those imports too.
5. `legend-controls.spec.ts`: a Notes check that reads `aria-pressed` from the button keeps working (it's a real `<button>` with `aria-pressed`).

## What else is in `274915c`, if path wants it

- tk-tooltip: `maxWidth` per tip, `closeDelay`, `pointAt(x, y, within?)` for an `AnchorTooltip` at a chart point, `--tk-tip-line-height`.
- tk-toggle: `look="pills"`, `value={null}` (none on), `--tk-tg-options-direction: column`, `--tk-tg-white-space`, `--tk-tg-on-border`, `className` and `data-value` per option. An option's tip now describes its radio for screen readers, not its label; nothing to change for it.
- tk-catalog: for path's Data page, its own spec.
- tk-multi-select: `inline` lists, `item.detail` and `renderItem`, `searchable`, `header`/`footer`, `disabled` with a reason string, `data-value` on rows, `onOpenChange`, `Group.tip`.

## Acceptance criteria

- No MUI `ToggleButton` left; the Notes buttons are tk `ToggleButton`s, the same height as the rows beside them, in both themes.
- `pnpm build` and path's Playwright tests pass.

## Done (2026-12-27)

As specced, pinned at tk dist `f9dbc47` (tk `a170eec`, a superset of `274915c` with tk-catalog's `airports` mode), with `tk-catalog` added at the same pin for `/data`. Beyond the steps:

- **`NotesButton`** (`Toggle.tsx`) is the one Notes button both pages render: tk's `ToggleButton` with path's `Tooltip` and icons/text setting, like path's `Toggle` wrapper. Its tip is the old one ("Show/hide notes on service disruptions (a)").
- **The site's Vite-starter `button` rules outranked tk's one-class rules**: `button:hover`'s purple border, and each theme's `button` background and color, which hid the pressed tint in both themes. They now skip it (`button:not(.tk-tg-button)`, `index.scss`). tk-toggle's README notes this since tk `cf047d3`.
- **Looks:** `.tk-tg-button` shares `.tk-tg-option`'s type (Roboto, 500, uppercase, `line-height: 1.75`), so it's 38.75 px like the rows; `--tk-tg-on-border` keeps a pressed button's border the rows' gray. Checked off, hover and pressed in both themes against the rows' variables.
- **MUI is gone:** the Notes buttons were its last components, so `main.tsx`'s `MuiThemeProvider` and `@mui/material` and `@rdub/icons` (only its MUI theme was used) went too. JS 1910 → 1818 KB; tk's newer CSS takes CSS 72 → 75 KB. Budgets: JS 1920 → 1850, CSS 74 → 78.
- **e2e:** the Notes button's keyboard ring is tk's solid outline now (`focus-ring.spec.ts`); tk-multi-select's "All …" checkbox is a `.tk-ms-row` since tk `0fff8d3`, so `multi-select.spec.ts` counts rows with `:not(.tk-ms-all)`.
