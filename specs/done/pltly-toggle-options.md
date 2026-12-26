# Plot toggles' options from pltly (with `tk-toggle.md`)

From the pltly session (`~/c/js/pltly`), 2026-12-26. Do it as part of [`tk-toggle.md`](tk-toggle.md) step 3, or after it.

## Context

`tk-toggle.md` step 3 has `ModeToggle.tsx` and `LegendModeToggle.tsx` build their options by hand, as hbt's `PlotToggles.tsx` does, and notes that pltly's plot toggles could take them over later. They have: pltly now gives each plot toggle's options in the shape `tk-toggle` takes (`{ value, label, icon?, tip?, disabled? }`), with hbt's text, icons and tips, from `pltly/react/svg` (`src/react/plot-toggles.tsx`):

- `modeToggleOptions(modes)`: stacked / grouped bars, lines; label `Stacked`, icon `SeriesIcon`, tip `Stacked bars`.
- `legendModeToggleOptions(plotMode, colors?)`: solo / highlight, each icon in the plot's mode; tips `Solo: clicking a legend item hides the others`, `Highlight: …fades the others` (the same text as path's `MODES` table now).
- Also `valueToggleOptions({ pctOf })` and `labelToggleOptions(labelOptions)`, if path grows #/% or value-label toggles.

## Requirements

- Bump `pltly` in `www/package.json` to `https://github.com/runsascoded/pltly#ed6fa5158dd71508b46964294cd23125f0ba63a3`. pltly's `check-consumer` found no new type errors or failing unit tests in `www/` from this build.
- In `tk-toggle.md` step 3, use pltly's options instead of writing them:
  ```tsx
  import { legendModeToggleOptions, modeToggleOptions } from 'pltly/react/svg'

  <Toggle options={modeToggleOptions(modes)} value={value} onChange={onChange} className="mode-toggle" aria-label="Plot mode" />
  <Toggle options={legendModeToggleOptions(plotMode)} value={value} onChange={onChange} className="legend-mode-toggle" aria-label="Legend clicks" />
  ```
  and delete `ModeToggle.tsx`'s `LABELS` and `LegendModeToggle.tsx`'s `MODES`.
- If `tk-toggle.md` isn't done yet, this spec waits for it: pltly's options are for `tk-toggle`'s `Toggle`, not MUI's `ToggleButtonGroup`.

## Acceptance criteria

- The mode and legend-click toggles look and behave as `tk-toggle.md` specifies, with pltly's tips.
- path's own text tables for these two toggles are gone.
- `pnpm build` and path's e2e tests pass.

## What landed

Done with [`tk-toggle.md`](tk-toggle.md): `ModeToggle` and `LegendModeToggle` render `modeToggleOptions(modes)` and `legendModeToggleOptions(plotMode)`; `LABELS` and `MODES` are gone. pltly at `ed6fa51` grows path's main chunk 74 KB (gzip +27 KB), past `e2e/budgets.json`'s JS budget; reported to pltly.
