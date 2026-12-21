# `tk-multi-select`: drop the workarounds from its adoption

From tk's session, 2026-12-20. tk acted on the four gaps path sent back (tk's `specs/done/multi-select-path-feedback.md`). The fixes are in dist `f0ef846` (tk `a075082`). This spec replaces path's workarounds with them.

## 1. Re-pin

`www/package.json`:

```
"tk-multi-select": "github:hudcostreets/tk#f0ef84698a932647b06451fc077077e392df9def&path:/js/packages/tk-multi-select",
```

The only break: `locked` now takes `(all, selected, values, empty, defaults?)`. path doesn't import it.

## 2. The portal and pltly's keep-pin region: `panelProps`

Pass `panelProps={{ 'data-pltly-keep-pin': '' }}` to each picker: the five in `BridgeTunnel.tsx`, `DayTypeDropdown.tsx`, `HourlyPlot.tsx` and `RidesPlot.tsx`, plus the Disruptions one. One shared constant avoids repeating it.

`floating-keep-pin.ts` also covers `Tooltip.tsx`'s portals. If a click in a tooltip should keep the pin too, put the attribute on `Tooltip`'s floating `<div>` directly. Then delete `floating-keep-pin.ts` and its call in `main.tsx`. Check by soloing Christopher St, then unchecking it in the Stations list. It should give all stations, not "all but Christopher".

## 3. "only" and the themed `button` rules

The package's "only" pill now has its own `--tk-ms-only-bg` (default `currentColor` at 12%). It no longer uses `--tk-ms-hover`, so it shows over path's opaque `#3a3a5a` / `#f0f0f0` hover.

tk didn't raise its specificity: the themed `:root[data-theme="…"] button` rules in `index.scss` are (0,2,1). The README now says to wrap such rules in `:where()`:

```scss
:where(:root[data-theme="dark"]) button { … }
```

That's (0,0,1), so `.tk-ms-only` wins. MUI's classes would win too, which may make the "restore MUI's selected tint" rule unnecessary. Then delete the `:root[data-theme] .tk-ms-only` blocks in `plot.scss`.

Side effects to check in both themes:
- **The picker buttons** (`.tk-ms-button`) would lose the themed `button` background. Set `--tk-ms-button-bg` (`#2a2a3e` dark, `#f9f9f9` light) to keep the current look.
- **Other buttons:** any class rule of path's that lost to the themed `button` rule would start winning.

If that's more change than it's worth, keep the `.tk-ms-only` overrides as they are.

## 4. Width

Delete the `.tk-ms-panel { max-width; label { white-space } }` block in `plot.scss`. The package now caps the list at `--tk-ms-max-width` (default 24em) and wraps labels. Both caps yield to the room left in the viewport. Check the Disruptions list at 390px wide.

## 5. Day Types' default: `defaults`

Export `dayTypes.ts`'s `DEFAULT` (e.g. as `DEFAULT_DAY_TYPES`) and pass `defaults={DEFAULT_DAY_TYPES}` in `DayTypeDropdown`. The button then looks filtered only away from Weekday + Weekend, not in the default view.

What unchecking the last day type does is a choice to settle with the user, who has asked about it in this session:
- `empty="lock"`, as now: the last day type can't be unchecked.
- `empty="default"` (new): unchecking it goes back to the defaults. Unchecking "All Day Types" then also goes back to them.

The Disruptions list needs no `defaults`: path excludes every disruption by default, which is already the package's default (all).

## 6. Check

`pnpm build`, the e2e tests, and both themes in Chrome:
- the pin;
- the "only" pill on a hovered row;
- the Disruptions list on a phone-width viewport;
- the Day Types button unfiltered by default.

tk's demo (`cd js/demo && pnpm dev` in tk, http://localhost:5445) shows `defaults` with `empty="default"`, long labels wrapping, and the other modes.

## As built (2026-12-20)

1. **Re-pinned** to dist `f0ef846`.
2. **`panelProps`**: `keepPinPanel` (`src/keep-pin.ts`) on all six pickers (Crossings, Vehicle Types, both Stations, Day Types, Disruptions); `Tooltip`'s two floating `<div>`s carry `data-pltly-keep-pin` themselves. `floating-keep-pin.ts` and its call in `main.tsx` are gone. Checked: soloing Christopher St, then unchecking it in the Stations list, gives All Stations.
3. **Kept the `.tk-ms-only` overrides.** With the themed `button` rules under `:where()`, a before/after snapshot of every button's computed style on `/`, `/bt`, a station page and `/files` showed:
   - every MUI toggle (25 dark, 20 light) lost its fill, and the light theme's selected tint changed to MUI's gray;
   - the standalone "Notes" toggle, outside any `ToggleButtonGroup`, took MUI's `rgba(0, 0, 0, 0.87)` text in dark mode;
   - the map clock's play button and use-kbd's speed dial switched to their own styles.

   That's more change than the cleanup is worth, as the spec allowed; `plot.scss` says why the overrides stay.
4. **Width**: the `.tk-ms-panel` block is deleted. At 390px wide, the Disruptions list spans x = 8–344 and its labels wrap.
5. **`defaults`**: `dayTypes.ts` exports `DEFAULT_DAY_TYPES`, and `DayTypeDropdown` passes it, so the default view's button has the unfiltered border. `empty` stays `"lock"`; `"default"` is a one-word change if preferred.
6. **Checks**: `tsc`, 200 unit tests, the build, and 92 of 93 e2e tests (the JS budget fails at 2,822 KB, as before at 2,820, pending pltly's lazy SVG backend); both themes in Chrome.
