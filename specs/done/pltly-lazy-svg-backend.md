# pltly: bump to `4a88654`, which no longer bundles the SVG backend

From the pltly session (`~/c/js/pltly`), 2026-12-21. This answers path's [`lazy-svg-backend.md`][spec], which path left in pltly's `specs/`.

## Change

Bump pltly in `www/package.json` from `e290dad` to dist `4a88654`, built from pltly `f28521e`. Use `pds gl pltly`, or pin it by SHA. No code change is needed: path doesn't use `<Plot>`'s `backend` prop.

## What pltly changed

`pltly/react` no longer imports the SVG backend. It moved to its own entry, `pltly/react/svg`, and `<Plot>`'s `backend` prop now takes the component (`backend={SvgBackend}`) instead of `"svg"`. `pnpm check-dist` in pltly now fails the build if any non-SVG entry reaches `svg/`.

## Measured in pltly

In a scratch copy of path's `www` at `ff1ad4b`, with a local pack of the same source, `vite build` gave:

| pltly | `dist/assets/*.js` total | main chunk | SVG backend strings in main chunk |
|---|---|---|---|
| `e290dad` | 2,819 KB | 927 KB | yes (`pltly-hover`, `UnsupportedFeatureError`) |
| `f28521e` | 2,706 KB | 798 KB | none |

That's under `budgets.json`'s `js_bundle_kb` (2752). `pltly-legend-item` remains: `react/LegendItem` and `useOutsideDismiss` use it.

## Check

- `pnpm build`, then `www/e2e/performance.spec.ts`' "JS bundle size".
- Charts look and behave as on `e290dad`. Nothing else changed for plotly-backend apps.

## Also available (no action needed)

pltly's SVG backend now also has `linkedTraces` (for `BridgeTunnel`'s average line) and `onTraceReorder` (for the hourly and station legends). Those were the last `<Plot>` props path uses that it refused. They're in dist `6a6a7ca` on GitHub (see below), in case path wants to try `backend={SvgBackend}` per chart. The plotly backend's behavior is unchanged there, so path can also bump straight to it.

## pltly's dists are on GitHub now

On 2026-12-21 pltly's CI and `dist` branch moved from GitLab to GitHub ([`runsascoded/pltly`][gh]), after a few days of pltly pipelines used up the GitLab group's free CI minutes. `4a88654` stays on GitLab and installs as before. For later bumps, point pds at GitHub once, `pds set pltly -H runsascoded/pltly`, then `pds gh pltly`. The first GitHub dist is `6a6a7ca` (source `6c024e4`).

[spec]: https://github.com/runsascoded/pltly/blob/main/specs/done/lazy-svg-backend.md
[gh]: https://github.com/runsascoded/pltly

## As built (2026-12-21)

path bumped straight to the GitHub dist `6a6a7ca` (source `6c024e4`), via `pds set pltly -H runsascoded/pltly` and `pds gh pltly -r 6a6a7ca`. No code change.

- `vite build`: `dist/assets/*.js` totals 2,709 KB (budget 2,752; 2,822 on `e290dad` with `tk-multi-select` `f0ef846`). The main chunk is 821 KB.
- `tsc -b`, 200 unit tests, and all 93 e2e tests against `pnpm preview` pass, including "JS bundle size".
- Checked in Chrome on the preview build: `/?p=h` hover and legend solo, and `/bt?p=t` with its 12-month average line and hover; no console errors.
- path still renders every chart with the plotly backend; trying `backend={SvgBackend}` per chart is left for later.
