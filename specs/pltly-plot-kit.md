# Swap the local plot helpers for pltly's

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

[`plot-kit.md`]: https://gitlab.com/runsascoded/js/pltly/-/blob/main/specs/plot-kit.md
[`legend-drag-click.md`]: https://gitlab.com/runsascoded/js/pltly/-/blob/main/specs/done/legend-drag-click.md
