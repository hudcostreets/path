# Use `tk-multi-select` for the pickers

`www/src/MultiSelect.tsx` is now a package in [`tk`][tk-ms], shared with ctbk, hbt and disky. The props are the same as path's, so the five pickers only change their import. What path gains:

- Escape closes the list, focus moves into it and back, and keyboard users can reach "only" (now a button).
- The list opens upward near the foot of the page, and no ancestor's `overflow` can clip it (it's in a portal).
- `empty` says what unchecking the last item does (below).

Checked in a clone of `112d67c`, with the five imports changed: `tsc -b` and `vite build` pass on React 18, and in Chrome the stations picker lists its lines, regions, swatches and station links. The plots had no data there, and the e2e tests weren't run.

## Steps

1. In `www/`:
   ```bash
   pnpm add "https://github.com/hudcostreets/tk#3a2c019da4bc6ba3f3ba8f48a6d8781c86dd60e3&path:/js/packages/tk-multi-select"
   ```
2. `from "./MultiSelect"` → `from "tk-multi-select"` in `BridgeTunnel.tsx`, `DayTypeDropdown.tsx`, `HourlyPlot.tsx`, `RidesPlot.tsx` and `StationLinks.tsx`. Delete `src/MultiSelect.tsx`.
3. In `main.tsx`, `import "tk-multi-select/style.css"`.
4. Colors: set the package's variables in place of `plot.scss`'s picker rules, for both themes. On `:root` or `[data-theme]`, not on a wrapper: the list is in a portal. To keep today's look:
   - dark: `--tk-ms-bg: #2a2a3e; --tk-ms-border: #555; --tk-ms-hover: #3a3a5a`
   - light: `--tk-ms-bg: #fff; --tk-ms-border: #ccc; --tk-ms-hover: #f0f0f0`
   The rest are in the package's [README][tk-ms]. Then delete the rules for `.dropdown-row`, `.solo-link`, `.select-all`, `.group-section`, `.group-heading` and `.color-swatch`, from `plot.scss` and the light theme in `index.scss`. Nothing else uses them. `.station-dropdown` and `.station-list` stay until step 6.
5. `empty`, per picker:
   - Stations, crossings and vehicle types: the default, `'all'`. They already treat an empty selection as all; now unchecking the last item selects all again, rather than leaving a "Deselect All" that did nothing.
   - Day types allow none today, which leaves nothing to plot. `'all'` would stop that; `'allow'` keeps it.
6. The baseline's "disruptions excluded" dropdown in `RidesPlot.tsx` is another hand-made one, reusing `.station-dropdown`. Excluding none is meaningful there, so it can become a `MultiSelect` with `empty="allow"`, ``summary={s => `${s.length}/${baselineNotes.length} disruptions excluded`}``, and items from `baselineNotes`. Keep codes in `exclNotes` that aren't in `baselineNotes`: `onChange` only returns codes it lists. Then `.station-dropdown` and `.station-list` can go.
7. `e2e/multi-select.spec.ts` finds rows by `.station-dropdown`, `.dropdown-row` and `.solo-link`, and the "Select All" label. Now:
   - The button is `getByRole('button', { name: /^Day Types:/ })`; its name starts with `label`.
   - The open list is `getByRole('dialog', { name: 'Day Types' })`, in a portal, so not inside the plot's container. Its rows are `.tk-ms-row`, with `data-nested` instead of `.nested`.
   - "only" is `getByRole('button', { name: 'Only Weekend' })`.
   - The top row's label is "All Day Types", in every `empty` mode.
8. `pnpm build`, `pnpm test`. Check both themes in Chrome: path's global `button` rules (font weight, the hover border, light mode's background) apply to the picker's button too, which matches path's other buttons.

[tk-ms]: https://github.com/hudcostreets/tk/tree/main/js/packages/tk-multi-select
