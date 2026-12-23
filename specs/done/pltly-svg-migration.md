# Move path's charts onto pltly's SVG backend, and drop plotly.js

From the pltly session (`~/c/js/pltly`), 2026-12-23.

## Done (2026-12-23, branch `svg`)

- **pltly dist `41db4b1`** (after `b416aaf`: `05a70c4` adds SVG box zoom; `41db4b1` the touch fixes below). Airports keeps the fitted ticks: quarterly `Jan '23 Apr Jul Oct`, where plotly's were half-yearly.
- **`UnderLegend`** measures `.legend .bg, .pltly-legend-bg`.
- **The wrapper renders `<SvgBackend>` directly** (`pltly/react/svg`, strict), not `<Plot backend={SvgBackend}>`: `pltly/react` imports plotly's types. There's no `?plotly` flag; side-by-side review compared against `main`'s dev server. The wrapper fixes `yaxis2` too, so no chart drag-zooms on either backend.
- **Types**: `Trace`, `Layout`, `AnnotationLayout`, `ShapeLayout` from `pltly/svg`; the `Partial<Legend>` / `Partial<Layout>` casts are gone, and so is BridgeTunnel's no-op `legend.title`. `plotProps` needs no cast, so no stray `avg` to drop.
- **plotly.js is gone**: `PlotlyProvider`, the Vite entries, the type shims, the `.js-plotly-plot .hoverlayer` rule, and the three packages. The type check passes without them, and the build has no plotly.
- **e2e**: selectors per the table below. What a chart drew comes from `figureOf`, which `plot-utils.tsx` puts on `window` (`e2e/plot-dom.ts#figure`); solo-hidden traces are the ones that draw no marks (`drawnTraces`), because `figureOf`'s `data` is from before the solo hide. Bold legend text is the `font-weight` attribute (plotly set `style.fontWeight`). 95/95 pass against `pnpm preview`, as in CI.
- **Budgets**: JS 2,752 → 1,880 KB (the build: 2,739 → 1,839 KB; the main chunk grew 147 KB, plotly's 1,069 KB chunk is gone). The home page transfers 3,074 KB (4,034 KB on plotly, in CI). The CSS test no longer skips plotly's `index-basic-*.css`.
- **Phones** (Pixel 7 emulation): a swipe that starts on the plot area scrolls the page on every chart (`/`, `/bt`, a station page), with `touch-action: auto`, before and after a tap; so does one that starts on the legend (on `05a70c4`, the rides legend's scrolled 0 px).

### Fixed in pltly along the way

- A vertical swipe that started on a wrapped horizontal legend (the rides and hourly charts' 13 stations on a phone) was claimed by `useLegendDragReorder`, so the page didn't scroll (on plotly too). As of `41db4b1`, a touch reorder starts only after a 400 ms long-press; wrapped legends drop in reading order.
- As of `41db4b1`, touch never pans or zooms unless an app sets `config.touchDrag`. path fixes every axis anyway.

## Where things stand

Every chart in path now validates against pltly's SVG schema in strict mode, as of pltly dist `b416aaf` (source `bb7265c`). On 12-22 pltly read each chart's traces, layout and props; what would have thrown, and where it's fixed:

| Chart | Attribute | Fixed in |
|---|---|---|
| EntriesVsExitsBars (every render) | the ratio trace's `mode: 'lines+markers+text'`, `marker.line`, `textposition`, `textfont` | `70f0969` |
| HourlyPlot, lines view (`?hm=l`) | `mode: 'lines+text'`, `LINE_MARK_LABELS` (`texttemplate`, `textposition`, `cliponaxis`, `textfont`) | `70f0969` |
| RidesPlot, TrafficPlot, once a year is active | per-bar `marker.opacity` (from `seriesTraces` in stack mode) | `245100f` |

pltly's parity harness has fixtures shaped like the first two (peak / trough labels on lines with `cliponaxis: false`; the ratio line on `y2` over overlay bars, outlined markers, `+x%` labels), and they match plotly's layout (label positions, outlines, legend), on both stock plotly and the fork.

Everything else validated: Airports' stacked bars and `%{fullData.name}` templates, MonthlyPlots' and BTMonthlyPlot's active-trace styling (`width`, `zorder`, `<b>`, outside text, `textangle`, `constraintext`, `cliponaxis`), StationPage's rank line (`shape: 'hv'`, reversed range, `dtick: 'M12'`) and its note rects and `hovertext` annotations, `repelLabels`' annotations, the `xref: 'paper'` line shape, `legend.traceorder` / `entrywidth`, `linkedTraces`, the hour-of-week category axis with divider shapes, and the props path passes (`onTraceReorder`, `legendRow`, `soloMode`, `disableSoloDismiss`, `externalActiveTrace`, the change callbacks).

## The bump changes one chart on plotly too

pltly `d7f59d2` (between path's `6a6a7ca` and this dist) fits year and date x ticks by default: as many unrotated labels as fit the plot's width, on axes whose ticks the app hasn't set (`tickmode`, `tickvals`, `ticktext`, `dtick`, `nticks`). Every path chart sets its x ticks except **Airports** (`src/Airports.tsx:329`: `type: 'date'` with only `tickformat` / `hoverformat`), so its labels change with the bump. Keep the fitted ticks, or pass `fitTicks={false}` to that `<Plot>` to keep plotly's.

## What's lost on SVG without a change here

- **The legend controls.** `UnderLegend` (`src/LegendModeToggle.tsx:47`) finds the legend with `.legend .bg`; SVG's is `.pltly-legend-bg`. Without a fix, the mode and SOLO / HIGHLIGHT controls stay `visibility: hidden` on wide screens (Rides, StationPage rides, Hourly, BT Traffic). `querySelector('.legend .bg, .pltly-legend-bg')` works on both backends, so it can land before the flip.
- **Box zoom on EntriesVsExitsBars' `yaxis2`, probably.** The wrapper fixes `xaxis` and `yaxis` only (`src/plot-utils.tsx:120-121`); on desktop plotly likely still rescales `yaxis2` on a vertical drag. SVG doesn't zoom. If that's not wanted, fix `yaxis2` too (in the wrapper, when the layout has one), and both backends agree.
- Nothing else: there are no `Plotly.*` calls, and the hover, legend and solo behavior is pltly's on both backends.

## Plan

1. **Bump** to dist `b416aaf`: `pds gh pltly -r b416aaf` (`.pds.json` already has the GitHub repo). Decide Airports' ticks (above). Land the `UnderLegend` selector fix.
2. **Flip the wrapper.** `Plot` in `src/plot-utils.tsx` renders `<PltlyPlot backend={SvgBackend} …>` (`import { SvgBackend } from 'pltly/react/svg'`), `strict` on (the default). All charts go through it, and all validate, so they can flip together. A `?plotly` URL flag that switches back to `'plotly'` makes side-by-side review easy while migrating; drop it with plotly.
3. **Port the e2e tests** to SVG's DOM (below). Their assertions stay the same; only how they find things changes.
4. **Remove plotly.js:**
   - `src/main.tsx:7, 131, 194`: `PlotlyProvider` and the `plotly.js/basic` loader.
   - `vite.config.ts:11-13, 37, 41, 47, 50`: the `plotly.js/basic` alias, `optimizeDeps`, `commonjsOptions` and `external` entries.
   - `src/vite-env.d.ts:4-12`: the `plotly.js-dist-min` and `plotly.js/basic` shims.
   - `package.json`: `plotly.js` (the fork), `plotly.js-dist-min`, `@types/plotly.js`.
   - Type imports from `plotly.js` (`Data`, `Layout`, `Annotations`, `Margin`, `Legend`, in `plot-utils.tsx`, `BridgeTunnel.tsx`, `HourlyPlot.tsx`, `Airports.tsx`, `annotations.tsx`, `EntriesVsExitsBars.tsx`, `MonthlyPlots.tsx`, `StationPage.tsx`, `RidesPlot.tsx`, including `RidesPlot.tsx`'s inline `import("plotly.js").Annotations`): use `pltly/svg`'s `Trace`, `Layout`, `AnnotationLayout`, `ShapeLayout`, `AxisLayout`, `LegendLayout`, and `NonNullable<Layout['margin']>`. These are what `SvgBackend` checks, so the compiler catches what strict mode would. The `as Partial<Legend>` casts can go: `LegendLayout` has `entrywidth` and `traceorder`.
   - The wrapper's props: `SvgBackendProps` (from `pltly/react/svg`) instead of `pltly/react`'s `PlotProps`, which imports plotly's types. BridgeTunnel's `{...plotProps as any}` (around `:336`) also passes a stray `avg`; drop it rather than keep the cast.
   - pltly imports: `pltly/react` and `pltly` import plotly's types. `usePlotAreaWidth` and `SeriesIcon` come from `pltly/react/svg` too; `pltly/plotly` (`hourTicks`, `fitTicks`, `repelLabels`, `INFERNO`, `getColorAt`, …) and `pltly/core` are plotly-free already.
   - Check: `pnpm build` has no plotly in its chunks, and the type check passes with plotly.js uninstalled. pltly's `test/no-plotly` is a small app that does both.
5. **Budgets.** `e2e/budgets.json`'s `js_bundle_kb` (2752) is close to the build with plotly: the SVG backend added about 110 KB while both were bundled (measured on `f28521e`; it has grown since), so a commit with both may fail "JS bundle size". Doing steps 2-4 on one branch avoids that; after plotly goes the bundle shrinks by plotly's chunk, and the budget can come down to match.

## e2e selectors

`legend-interaction`, `legend-reorder`, `legend-controls`, `pin-sync`, `weekend-split`, `station-page`, `section-spy`, `ym-sync` and `performance` select plotly's DOM or read its graph div (`.data`, `_fullData`, `_fullLayout`), as do `scrns.config.ts` and `scripts/capture-gifs.ts`. SVG has no graph div. What to use instead:

| plotly | SVG |
|---|---|
| `.js-plotly-plot` | `svg.pltly-svg` (inside the plot's container, as before) |
| `.legend .traces`, `.legendtext` | `.pltly-legend-item` (`data-trace`), its `text` |
| `.legend .bg` | `.pltly-legend-bg` |
| `.legendtoggle` | `.pltly-legend-hit`, which takes the pointer |
| `.hoverlayer .legend …` (unified hover rows) | `.pltly-hover-unified .pltly-hover-item` (`data-trace`), its `text` |
| `.nsewdrag` (hover target) | `rect.pltly-plot-bg`, the plot area |
| `.xtick text` | `g.pltly-xaxis text` |
| `_fullLayout.yaxis.range` | `g.pltly-yaxis`'s `data-range` (`"lo,hi"`) |
| `_fullLayout.legend.orientation` | the legend items' positions (one row: same `y`) |
| `.data.map(d => d.name)` (trace order) | the order of `.pltly-legend-item`s, or `onTraceReorder`'s argument |
| `_fullData[i].visible === 'legendonly'` | trace `i` draws no `g.pltly-bars[data-trace="i"]` / `g.pltly-scatter[data-trace="i"]`, and its legend item is faded (`opacity`) |
| `_fullData[0].x` / `.y` (the data a chart got) | not in the DOM as data; have the wrapper expose it for tests (e.g. a `data-*` attribute on its container), or assert on what's drawn (tick labels, hover rows) |

`legend-reorder.spec.ts` times its drag hold to plotly's double-click window. Both backends use the same drag hook (`useLegendDragReorder`); SVG handles legend clicks itself, so the hold no longer has a plotly window to clear, and the test can keep or drop it.

## When something throws

Strict mode throws `UnsupportedFeatureError`, naming the attribute (e.g. `scatter.marker.symbol`, `layout.yaxis2.visible`). Don't work around it in path: message the pltly session with the chart, the error, and the `file:line` that sets it. It'll come back as a pltly fix and a dist SHA.

## Acceptance

Per chart, the same tick labels, legend entries and order, hover rows and interactions (hover / pin / solo / reorder, the legend controls) as on plotly, not the same pixels. The e2e suite passes with every chart on SVG, and the build has no plotly.js.
