# Swap the local plot helpers for pltly's

**Status: done** (2026-12-20). See [As built](#as-built).

From the pltly session, 2026-12-19. The helpers path and hbt each copied are in pltly now, mostly under the same names (pltly's [`plot-kit.md`], "As built", has the differences). Use dist `c7b7a5b` or later (`pds gl pltly`): earlier ones lack them, or fail to load in vitest. It also has the legend drag / click fix from [`legend-drag-click.md`].

## Swap

| Delete | Import instead |
|---|---|
| `www/src/ticks.ts` | `fitTicks` from `pltly/plotly`; the type `Ticks` is `FittedTicks` |
| `HOUR_LABELS`, `hourLabel`, `hourTicks`, `ladder` in `www/src/hour-of-week.ts` | `pltly/plotly`; `ladder` is `tickLadder`. The week helpers stay |
| `PlotMode`, `modeParam`, `resolveMode` in `www/src/series-order.ts` | `pltly/core`. `modeParam` is a plain `{ encode, decode }` object, which is use-prms's `Param` shape. The order helpers stay |
| `www/src/series-icons.ts` | the same names from `pltly/core`, except `IconMode` is `PlotMode`, `FADED` is `ICON_FADE`, and `Shape` is `IconShape` |
| `www/src/SeriesIcon.tsx` | `SeriesIcon` from `pltly/react` |
| `www/src/usePlotAreaWidth.ts` | `pltly/react`. Its first-draw guess doesn't allow for a legend beside the plot: pass path's `guess` as the second argument to keep that |

`hour-of-week.test.ts` passes with this swap. `pltly/core` and `pltly/plotly` import neither React nor plotly, so the Worker's cards can use them.

Keep `ModeToggle.tsx` and `LegendModeToggle.tsx`: the shared toggles wait for a shared `Seg` (pltly's `specs/controls.md`, on hold).

Also there, if useful: `yearTicks`, `seriesTraces` (stacked / grouped bars or lines, counts or %, value labels), `legendBelow` (a legend a fixed distance under the axis, and the margin that holds it), `legendModeParam`, `fmtNum`, `fmtPct`.

## What changes on the page

**`<Plot>` follows its container's size**: a new `style.height`, or a container that narrows without a window resize, redraws at the right size. Any workaround for that can go.

## Done when

The local copies are gone, `pnpm test:unit` passes, and the hourly and rides plots look right at desktop and phone widths in each mode.

## As built

On dist `e290dad` (built from pltly `7b4a3fb`; `pds gl pltly` from `www/`, which needs a `www/.pds.json`).

- **The table's swaps**, as listed. `hour-of-week.ts` keeps `weekTicks` (now on `tickLadder`, typed `FittedTicks`), `WEEK_*`, `hourlyMeans`, `weekValues`. `series-order.ts` imports `PlotMode` / `resolveMode` for `seriesLayout`; `modeParam` comes from `pltly/core` wherever a page or the card reads `?hm` / `?rm`. `HourlyPlot` passes its old guess (`plotWidthGuess`: the window less 70px, or 430px when the legend sits beside the plot) to `usePlotAreaWidth`.
- **Also swapped, from "Also there"**: `LegendMode` / `legendModeParam` (hourly `?hl`, B&T `?l`; `LegendModeToggle.tsx` keeps only the toggle and `useLegendControls`), and `FADE_OPACITY` (0.4, `plot-utils.tsx`). Same codes and values, so URLs are unchanged. Not adopted here: `yearTicks` (the rides plot's date axis keeps its ticks), `seriesTraces`, `legendBelow`, `fmtNum` / `fmtPct`.
- **The Worker's hourly card** reads `HOUR_LABELS` from `pltly/plotly` and `modeParam` / `PlotMode` from `pltly/core`; `tsc -p worker` passes.
- **`scripts/icon-palette.ts`** draws pltly's `iconShapes` / `iconSvg`. Its page is the same but for attribute quotes (pltly's `iconSvg` writes `'`).
- **Tests stay in path**, importing from pltly: `hour-of-week.test.ts`'s `hourTicks` cases (the hourly axis at path's plot widths) and `series-order.test.ts`'s `modeParam` / `resolveMode` cases (the `?hm` / `?rm` codes in path's URLs). Both pass unchanged.
- **`<Plot>` following its container**: path had no workaround to remove.

Checked: `pnpm test:unit` (123 tests), `tsc -b`, `tsc -p worker`, and the plot e2e specs (`legend-controls`, `legend-interaction`, `station-page`, `pin-sync`, `weekend-split`, `day-type-sync`: 54 tests). In Chrome, at 1240px and in a 390px frame: hourly by station (stacked, grouped, lines), by day type (24h lines; week stacked), the week axis by station; rides by station (lines, stacked), by day type (TOTAL, stacked); a station page's rides (TOTAL, stacked) and hourly (grouped). Ticks thin as before ("12a 2 4 … 12p 2 …" at 317px of plot), and the mode / SOLO / HIGHLIGHT icons draw as before.

[`plot-kit.md`]: https://gitlab.com/runsascoded/js/pltly/-/blob/main/specs/plot-kit.md
[`legend-drag-click.md`]: https://gitlab.com/runsascoded/js/pltly/-/blob/main/specs/done/legend-drag-click.md
