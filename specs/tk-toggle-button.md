# Notes buttons: tk-toggle's `ToggleButton`, and a repin to tk `7792415`

## Context

path's `specs/done/tk-toggle.md` step 8 left the Notes buttons (`RidesPlot.tsx`, `StationPage.tsx`) on MUI's `ToggleButton`, since `Toggle` is a row of options and Notes is one on/off button. It said tk could add a one-button switch, which hbt and pltly would use too. tk has added it: `ToggleButton`, in `tk-toggle`, in the same look as `Toggle`.

path last pinned tk at dist `f61e2c3` (path's `5ebd767`, local, not deployed). The newest dist is `7792415` (tk `14e97e6`).

## Steps

1. Repin all three tk packages in `www/package.json` to `7792415`:
   `github:hudcostreets/tk#7792415&path:/js/packages/tk-multi-select` (and `tk-toggle`, `tk-tooltip`), then `pnpm install`. Use the full sha if pnpm wants one (`git -C ~/c/hccs/tk rev-parse h/dist`).
2. Replace each Notes `ToggleButton` from MUI with tk's:
   ```tsx
   import { ToggleButton } from 'tk-toggle'
   <ToggleButton label="Notes" icon={<NotesIcon />} pressed={showNotes} onChange={setShowNotes} Tip={Tooltip} />
   ```
   It renders `<button type="button" aria-pressed class="tk-tg-button">`, following the same icons/text setting as the `Toggle`s (`show`, default `'icons'`). `tip` sets a tip other than the label. An `onClick` of path's own runs first, and `preventDefault()` there cancels the change.
3. Its height should match the `Toggle` rows beside it (38.75px today, from the `.tk-tg-option` rules in `done/tk-toggle.md`'s "What landed"). Check that in Chrome, and set `.tk-tg-button` padding to match if it's off.
4. When nothing renders a MUI `ToggleButton` any more, delete the remaining MUI toggle rules. If MUI's `ToggleButton` was the last thing using `@mui/material`'s toggle exports, drop those imports too.
5. `legend-controls.spec.ts`: a Notes check that reads `aria-pressed` from the button keeps working (it's a real `<button>` with `aria-pressed`).

## What else is in `7792415`, if path wants it

- tk-tooltip: `maxWidth` per tip, `closeDelay`, `pointAt(x, y, within?)` for an `AnchorTooltip` at a chart point, `--tk-tip-line-height`.
- tk-toggle: `look="pills"`, `value={null}` (none on), `--tk-tg-options-direction: column`, `--tk-tg-white-space`, `className` and `data-value` per option.
- tk-multi-select: `inline` lists, `item.detail` and `renderItem`, `searchable`, `header`/`footer`, `disabled` with a reason string, `data-value` on rows.

## Acceptance criteria

- No MUI `ToggleButton` left; the Notes buttons are tk `ToggleButton`s, the same height as the rows beside them, in both themes.
- `pnpm build` and path's Playwright tests pass.
