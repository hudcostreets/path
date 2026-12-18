# Plot modes and series order: stacked, grouped, lines; reorderable legends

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
| Hourly | by station | stack, lines |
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
- Trace order follows: stack and lines draw `reverse(display)` with `legend.traceorder: "reversed"` (Plotly stacks data bottom-up, and later lines draw on top); group draws `display` with `"normal"`.
- Dragging a legend item (pltly's `onTraceReorder`, which reports the legend's new order) sets the param.

Param: rides `ro`, hourly `ho`: a kind code then a base-64 integer, the Lehmer-code index of a permutation of that kind's canonical list (`s` stations, 13! < 64⁶; `d` day types; `r` directions). E.g. `ho=s3vQ`. Relative to the canonical list, not the default order, so its meaning doesn't shift when the range (and the default order) does. A view shows its series in the param's order when the param's kind is the view's; otherwise its default, leaving the param for a switch back. Series the view filters out keep their slots, so a reorder among the shown ones moves only those.

Base-64 alphabet `0-9 A-Z a-z - _`, so small indexes read as digits.

### Shared code

`src/series-order.ts`, DOM-free (the Worker imports it):
- `PlotMode`, `modeParam`, `resolveMode`.
- Permutation codec: `permIndex`, `fromPermIndex`, `b64` encode / decode; `orderParam(kinds)`.
- `defaultOrder(series, mode, …)`, `displayOrder(names, param, default)`, `reorder(…)` (merge a dragged order into the full one), `traceOrder(display, mode)`.
- `seriesTraces(series, mode, display)`: Plotly bar / line traces and the layout bits (`barmode`, `legend.traceorder`); each plot adds its own extras (rides' 12-month average, hourly's peak labels).

Candidates to upstream once settled: the permutation param into use-prms, the legend footer (below) into pltly.

### SOLO / HIGHLIGHT under the legend

Two small icon buttons under the legend's last item (positioned from the legend's box after each render; below the plot when the legend is horizontal, on narrow screens): SOLO (one bar, the others hidden) and HIGHLIGHT (one bar, the others faded), with floating-ui tooltips. Mode toggles use icons too (lines, stacked bars, grouped bars), in the controls row.

### Hourly card

`/og/hourly.png` reads `hm` / `ho` like the page (kept in the canonical query only when they differ from the view's default), and gains a lines renderer.

## Phases

1. `series-order.ts` + unit tests.
2. Hourly plot: modes, order, drag-reorder; card: modes, order, lines; e2e.
3. Rides plot (home + station pages): modes, order, drag-reorder; e2e.
4. Legend footer with SOLO / HIGHLIGHT icons (hourly, B&T); mode icons.
