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
   `3a2c019` was still the newest `dist` with the package (2026-12-20).
2. `from "./MultiSelect"` → `from "tk-multi-select"` in `BridgeTunnel.tsx`, `DayTypeDropdown.tsx`, `HourlyPlot.tsx`, `RidesPlot.tsx` and `StationLinks.tsx`. Delete `src/MultiSelect.tsx`.
3. In `main.tsx`, `import "tk-multi-select/style.css"`, before path's own SCSS, so path's rules win ties.
4. Colors: set the package's variables in place of `plot.scss`'s picker rules, for both themes. On `:root` or `[data-theme]`, not on a wrapper: the list is in a portal. To keep today's look:
   - dark: `--tk-ms-fg: #e4e4e4; --tk-ms-bg: #2a2a3e; --tk-ms-border: #555; --tk-ms-hover: #3a3a5a`
   - light: `--tk-ms-fg: #213547; --tk-ms-bg: #fff; --tk-ms-border: #ccc; --tk-ms-hover: #f0f0f0`
   `--tk-ms-fg` is the page's text color; the default, `CanvasText`, is starker. The rest are in the package's [README][tk-ms]. Then delete the rules for `.dropdown-row`, `.solo-link`, `.select-all`, `.group-section`, `.group-heading` and `.color-swatch`, from `plot.scss` and the light theme in `index.scss`. Nothing else uses them. `.station-dropdown` and `.station-list` stay until step 6.
5. `empty`, per picker:
   - Stations, crossings and vehicle types: the default, `'all'`. They already treat an empty selection as all; now unchecking the last item selects all again, rather than leaving a "Deselect All" that did nothing.
   - Day types: `'lock'`. They allowed none, which left nothing to plot; the entries-vs-exits chips (the same `?d=`) already refuse to drop the last day type. `'all'` would jump to all four, Holiday included, which isn't the default three.
6. The baseline's "disruptions excluded" dropdown in `RidesPlot.tsx` was another hand-made one, reusing `.station-dropdown`. Excluding none is meaningful there, so it's a `MultiSelect` with `label="Disruptions"`, `empty="allow"`, ``summary={s => `${s.length}/${baselineNotes.length} disruptions excluded`}``, and items from `baselineNotes`. Codes in `exclNotes` that aren't in `baselineNotes` are kept: `onChange` only returns codes it lists. `.station-dropdown` and `.station-list` are gone.
7. `e2e/multi-select.spec.ts` (and one test in `day-type-sync.spec.ts`) found rows by `.station-dropdown`, `.dropdown-row` and `.solo-link`, and the "Select All" label. Now:
   - The button is `getByRole('button', { name: /^Day Types: / })`; its name starts with `label`.
   - The open list is `getByRole('dialog', { name: 'Day Types' })`, in a portal, so not inside the plot's container. Its rows are `.tk-ms-row`, with `data-nested` instead of `.nested`.
   - "only" is `getByRole('button', { name: 'Only Weekend' })`.
   - The top row's label is "All Day Types", in every `empty` mode.
8. `pnpm build`, `pnpm test`. Check both themes in Chrome.

## Outcome (2026-12-20)

Done as above, plus three things the plan didn't foresee:

- **A click in a list unpinned the plot first.** pltly unpins a soloed trace (one station, day type, crossing) on any click outside `[data-pltly-keep-pin]`, and the control rows carry that attribute; the old dropdowns were inside them, the package's lists are in portals under `<body>`. So with one station selected, unchecking it gave "all but it", and checking a second gave "all but the second". `src/floating-keep-pin.ts` marks each Floating UI portal (`[data-floating-ui-portal]`) with `data-pltly-keep-pin` as it's added (a `MutationObserver` on `<body>`'s children), called from `main.tsx`. Tooltips' portals get it too, harmlessly. e2e: "a click in the list keeps a pinned station".
- **"only" buttons.** path's themed `button` rules (`:root[data-theme] button`, specificity 0,2,1) outrank `.tk-ms-only` (0,1,0), so "only" took the page buttons' color and background. And the package draws its pill with `--tk-ms-hover`, which, once opaque, matches the hovered row behind it. `plot.scss` keeps the old muted, translucent pill (`:root[data-theme] .tk-ms-only`).
- **Long labels on phones.** The disruptions' labels made that list ~436px wide, past a 390px viewport (the old dropdown overflowed too). `.tk-ms-panel { max-width: calc(100% - 16px) }`, with its labels wrapping.

Step 8's note didn't hold: path's `button { font-weight: 500 }` doesn't reach the picker's button (its `font: inherit` outranks it). The hover border (`#646cff`) and each theme's button background do.

Day types under `'lock'`: an old `?d=` (none) link shows "All Day Types" in the picker, since an empty selection shows as all, while the plots stay empty. Only hand-made or old links reach it.

Checks: `tsc -b`, `pnpm test:unit` (123), `pnpm build`, and the bundle budgets (JS 2135/2176 KB, CSS 63/64 KB) pass. e2e on a dev server: all pass but "PATH page transfer size and request count", which fails the same way without these changes (dev serves unbundled modules: 10,436 KB against a 5,000 KB budget). In Chrome, dark and light, desktop and a 390px frame: each picker opens with its groups, headings, swatches and station links; "only" works by mouse, swatch and keyboard; Escape closes and refocuses the button; each `empty` behaves as above; the URL params (`s`, `d`, `c`, `v`, `x`) update as before.

For a `tk` spec:

- The panel takes no attributes and no portal root, so an app can't mark it for its own outside-click handlers (pltly's `data-pltly-keep-pin` here). A `panelProps` (or `portalRoot`) prop would replace path's observer; so would pltly treating `[data-floating-ui-portal]` as inside.
- `.tk-ms-only`'s background reuses `--tk-ms-hover`; with an opaque hover color the pill disappears on the hovered row. A separate `--tk-ms-only-bg` would fix it.
- The panel has no `max-width`, and its labels don't wrap, so long ones run off narrow screens. Floating UI's `size` middleware, or a viewport-relative `max-width` with wrapping labels, would cover it.

[tk-ms]: https://github.com/hudcostreets/tk/tree/main/js/packages/tk-multi-select
