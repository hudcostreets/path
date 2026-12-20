# Plot modes and series order: stacked, grouped, lines; reorderable legends

**Status: done** (2026-12-20). See [As built](#as-built).

## Problem

- The rides plot draws stations as lines (AVG/DAY) or stacked bars (TOTAL), with no way to switch. Its stack runs in `STATIONS` order (Christopher St. at the bottom, Hoboken at the top), which reads as arbitrary.
- The hourly plot stacks stations (same order) and groups day types and directions, also with no way to switch.
- Each plot builds its traces its own way, so a mode or order feature would be written twice, and again for the hourly card.
- SOLO / HIGHLIGHT is a text toggle in the controls row, far from the legend it acts on.

## Design

### Modes

`PlotMode = "lines" | "stack" | "group"`. Each plot offers the modes whose meaning holds in the current view; with one mode allowed, no toggle shows.

| Plot | View | Modes (default first) |
|---|---|---|
| Rides | by station, AVG/DAY | lines, stack (stack sums to the system's avg/day) |
| Rides | by station, TOTAL | stack, lines |
| Rides | by day type, TOTAL | stack, lines |
| Rides | RECOVERY; by day type, AVG/DAY | lines (sums mean nothing) |
| Hourly | by station | stack, group (24h axis only), lines |
| Hourly | by day type, 24h | group, lines (day types' averages don't sum) |
| Hourly | by day type, week | stack (day types fill disjoint days: one bar per hour), lines |
| Hourly | by direction | group, stack (entries + exits), lines |

Grouped bars only where there are few series: 13 stations × 24 hours would be 2px bars, and rides' 150+ months more so.

Params, absent = the view's default (a requested mode the view doesn't allow falls back to it): rides `rm`, hourly `hm`; codes `l` / `s` / `g`.

### Order

A display order: the legend's items, top to bottom.

- Default, absent a param:
  - stack: by total over the shown range, largest at the bottom; the legend mirrors the stack.
  - lines: rides, by last value (the legend mirrors the lines' right ends); hourly, by total, largest on top.
  - group: the canonical order (stations' `STATIONS`; day types' Weekday, Weekend, Saturday, Sunday, Holiday; Entries, Exits), bars left to right as the legend top to bottom.
  - Exception: hourly day types on the week axis fill disjoint days, so their legend reads in axis order (Sunday, Weekday, Saturday) in every mode.
- Trace order follows: stack and lines draw `reverse(display)` with `legend.traceorder: "reversed"` (Plotly stacks data bottom-up, and later lines draw on top); group draws `display` with `"normal"`.
- Dragging a legend item (pltly's `onTraceReorder`, which reports the legend's new order) sets the param.

Param: rides `ro`, hourly `ho`: a kind code then a base-64 integer, the Lehmer-code index of a permutation of that kind's canonical list (`s` stations, 13! < 64⁶; `d` day types; `r` directions). E.g. `ho=s3vQ`. Relative to the canonical list, not the default order, so its meaning doesn't shift when the range (and the default order) does. A view shows its series in the param's order when the param's kind is the view's; otherwise its default, leaving the param for a switch back. Series the view filters out keep their slots, so a reorder among the shown ones moves only those.

Base-64 alphabet `0-9 A-Z a-z - _`, so small indexes read as digits.

### Shared code

`src/series-order.ts`, DOM-free (the Worker imports it):
- `PlotMode`, `modeParam`, `resolveMode` (since moved to `pltly/core`: [`pltly-plot-kit.md`](pltly-plot-kit.md)).
- Permutation codec: `permIndex`, `fromPermIndex`, `b64` encode / decode; `orderParam(kinds)`.
- `defaultOrder(series, mode, …)`, `displayOrder(names, param, default)`, `reorder(…)` (merge a dragged order into the full one), `traceOrder(display, mode)`.
- `inOrder(series, names)`: the series in trace order.

- `seriesLayout(series, { modes, mode, kind, order, rank, dflt })`: a view's resolved mode, display order, series in trace order, and `legend.traceorder`; `seriesReorder(…)`: the order param after a drag.

Each plot builds its own traces from these. Hourly: `hourlyLayout(series, view)` in `src/hourly-view.ts` resolves the mode and returns the display order, the series in trace order, and `legend.traceorder`, for both `HourlyPlot` and the card. `hourlyReorder` turns a dragged legend order into the next `?ho`; rides' `ridesReorder` (`src/rides-modes.ts`), the next `?ro`. `hourlyMarks` labels peaks and troughs by mode (stack: totals; group and lines: per series).

Candidates to upstream once settled: the permutation param into use-prms, the legend footer (below) into pltly.

### SOLO / HIGHLIGHT under the legend

Two small icon buttons under the legend's last item (positioned from the legend's box after each render; below the plot when the legend is horizontal, on narrow screens): SOLO and HIGHLIGHT, with floating-ui tooltips, drawn in the plot's current mode: SOLO is one series' bars (stacked or grouped) or line, alone; HIGHLIGHT is that series with the others faded, stacked above and below it, grouped beside it, or as lines around it. Mode toggles use icons too (lines, stacked bars, grouped bars), and sit there as well. All are colored as series (Plotly's first three colors), at full strength whether selected or not (faded series at half opacity); the selected button shows by its background, in both themes. The shapes are data (pltly's `iconShapes`, in `pltly/core`), drawn by `SeriesIcon` (`pltly/react`) in the app and by `scripts/icon-palette.ts` into a palette page (every icon in mock toolbars and at 4×, dark and light, monochrome and colored, as a pair or as one toggle) for iterating on them. The controls span the legend's width (or their widest group's): mode and SOLO / HIGHLIGHT share a row when both fit, else each takes a full-width row.

### Hourly card

`/og/hourly.png` reads `hm` / `ho` like the page (kept in the canonical query only when they differ from the view's default), and gains a lines renderer.

## Phases

1. `series-order.ts` + unit tests.
2. Hourly plot: modes, order, drag-reorder; card: modes, order, lines; e2e.
   - Done: `hm` / `ho` on the page and the card (with a lines renderer); mode icons in the controls row (`src/ModeToggle.tsx`, floating-ui tooltips); keyboard actions `h l` / `h k` / `h g` (lines / stacked / grouped) and "default series order"; e2e legend expectations updated for canonical group order.
   - Done (2026-12-20): drag-reorder, once pltly stopped canceling `pointerdown` (its `specs/done/legend-drag-click.md`, in dist `e290dad`). `HourlyPlot` passes `onTraceReorder`, which sets `?ho` to `hourlyReorder({ groupBy, order }, drawn.display, dragged)`; station pages' hourly plots get it too.
3. Rides plot (home + station pages): modes, order, drag-reorder; e2e.
   - Done: `rm` / `ro` on the home page and station pages. `src/rides-modes.ts` (DOM-free) holds `ridesModes` and `ridesOrderParam`. `buildByStation` / `buildByDayType` build series, rank them over the shown x range (`ridesLayout` → `seriesLayout`), and draw bars (with the 12-month average over the stack) or lines. Day-type lines carry end labels in every metric. Mode icons sit in both controls rows; keys `r l` / `r k`, plus "default series order". The station page's subtitle names the rolling average only when stacked, and its legend moves left when lines end in labels.
   - Done (2026-12-20): drag-reorder. The home plot sets `?ro` to `ridesReorder(groupBy, order, built.display, dragged)`; the station page's, by day type, keeps `buildByDayType`'s `display` for the same. The station page's recovery plot doesn't read `?ro`, so it doesn't drag.
4. Legend footer with SOLO / HIGHLIGHT icons (hourly, B&T); mode icons.
   - Done: `src/LegendModeToggle.tsx` holds `legendModeParam` (shared by hourly `?hl` and B&T `?l`; since moved to `pltly/core`), the SOLO / HIGHLIGHT icons with floating-ui tooltips, and `UnderLegend`. `UnderLegend` renders in pltly's `legendRow` as a zero-height anchor after the plot, positioned from the legend's `.bg` box, and re-measures when the plot's DOM changes or the window resizes. With a horizontal legend (narrow screens) the icons sit in the controls row instead. B&T's SOLO / HIGHLIGHT InfoTip is gone; the icons' tooltips explain them. Mode icons (phase 2's `ModeToggle`) moved under the legend too: `useLegendControls` takes a plot's legend controls (mode, SOLO / HIGHLIGHT; skipping those a view lacks) and returns the `legendRow` for wide screens or the controls-row nodes for narrow ones, on the hourly, rides (home and station) and B&T plots. e2e: `e2e/legend-controls.spec.ts`.

## As built

- **Drag reports the legend's order, top to bottom.** pltly's `onTraceReorder` reads the legend items in DOM order, which is the display order in both `legend.traceorder`s (Plotly draws a reversed legend's items reversed), so the dragged order maps straight onto `display`. A drag among some of a view's series (the rest filtered out of the legend) moves only those, in the slots they held (`reorder`).
- **Clicks still pin / solo**, and a drag doesn't pin.
- **Tests:** `e2e/legend-reorder.spec.ts` starts each plot from its canonical order (`?ho=s0`, `?ro=s0`, `?ro=d0`), so the expected orders don't depend on the data: the hourly plot by station (stacked) and by direction (grouped, where the bars follow), the home rides plot by station, and a station page's rides plot by day type. Each checks the legend's exact order and the param after a drag, that the drag pinned nothing, and that a click then pins. Unit: `ridesReorder` in `rides-modes.test.ts`.
- **Limits, in pltly's `useLegendDragReorder`:**
  - A horizontal legend that wraps (phone widths, BY STATION's 13 stations in two columns) reads as vertical, its items not sharing a row, so drops go by row: dragging to another row works, along a row doesn't. One-row legends (day types, directions) reorder along the row.
  - Plotly counts a legend `mousedown` within 300ms of the previous one as a double-click, a drag's `mousedown` included, so a click that soon after a drag began resets the pin instead of setting it. Only an instant, scripted drag is that fast; the e2e drags hold 300ms before dropping.
- **Seen while checking, not from this:** with a mouse in a window under 600px, hovering a BY STATION legend item adds its badge to the subtitle, which can wrap onto another line and push the plot and legend down under the pointer.

Checked in Chrome on `localhost:8870`: dragging WTC to the top of the hourly legend (`/?p=h`) set `?ho=s2HAN1E` and restacked the bars, without pinning; clicking Hoboken then pinned it (`?s=o`) and kept the order; dragging Exits above Entries (`/?p=h&hg=r`) set `?ho=r1` and swapped the bars; on the home rides plot (`/?p=r`), dragging Hoboken to the top set `?ro`, and clicking Newark pinned it (`?s=n`); on `/station/hoboken?m=t`, dragging Weekday above Weekend set `?ro=d0` and restacked, and a click bolded the clicked day type; on `/station/grove-street`, dragging Weekend above Weekday in the hourly legend set `?ho=dO` and moved Weekend's bars to the left. In a 390px frame: dragging Weekend before Weekday along the one-row legend (`?hg=d`) set `?ho=dO`, and a drag from the last row of the station legend to the first set the same `?ho` as on desktop.
