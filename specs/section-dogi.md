# Section links + dynamic OG images

A link to a plot (`pa.hccs.dev/?p=hourly&hx=w&hg=d&ym=25-06,26-05`) should unfurl in Slack with an image of *that plot, in that view*, and a title and description that summarize it ("Avg hourly PATH entries over the week · Jun 2025 – May 2026"; "Quietest: Mon–Fri 3a, 232/hr. Busiest: Mon–Fri 8a, 27.4k/hr").

## Status quo (2026-12-17)

- **Hosting**: Cloudflare Pages project `pa` (HCCS account) serves `pa.hccs.dev` and `path.hudcostreets.org` (a Google-DNS CNAME to `pa-3pz.pages.dev`). `path-data deploy` runs `wrangler pages deploy`.
- **Meta**: `src/route-meta.ts` is the single source; at build, `vite-route-meta.ts` writes a `dist/<route>.html` copy of `index.html` per route (`/`, `/bt`, `/station/<slug>`, …). Every route's `og:image` is the static `/og.png` (the all-stations monthly plot, re-rendered by the `path-data months` stage).
- **Sections**: `src/useScrollAnchor.ts` writes the `h2`/`h3` in view to the URL **fragment** (`#hourly`). Fragments never reach the server, so nothing server-side can follow them.
- `?s=` is taken: the home page's station filter (`PathPlots.tsx`) and `/airports`' stack-by.

## Precedents

Same pattern, already shipped; follow them rather than a new design.

- **crashes** ([`section-dogi.md`][crashes-section-dogi], [`workers-assets-and-map-ogi.md`][crashes-wa]): Pages → Workers + Assets, then `use-prms/sections` in param mode (`?s=`), then per-section cards drawn as SVG in the Worker (`www/worker/og/`: `routes.ts`, `data.ts`, `svg.ts`, `render.ts` (resvg-wasm), `serve.ts`, `review.ts`, `inter-widths.ts`), colo-cached, with a 302-to-default fallback. Same HCCS account and `hccs.dev` zone; its `infra/` (Pulumi) holds `WORKER_DOMAINS` and `SAAS_HOSTNAMES` (`crashes.hudcostreets.org` via CF for SaaS).
- **hbt**: W+A Worker; chart cards rendered in the Worker; map cards from pre-rendered captures (`f631ad8`).
- **disky** ([`use-prms-sections.md`][disky-sections]): where `use-prms/sections` came from; picked a non-default key because `?s=` was taken.

## Design

### 1. Client: param-mode section spy

- Bump `use-prms` to a build with `use-prms/sections` (crashes pins `github:runsascoded/use-prms#9f401bc`; npm `0.5.0` lacks it). Re-verify every `useUrlState` consumer after the bump.
- Replace `useScrollAnchor` with `useSectionSpy({ mode: { kind: 'param', key: 'p' } })` (`p` for plot; unused today). Old `#hourly` links are adopted into `?p=hourly` (the default `adoptFragment`).
- Registry `src/sections.ts` (DOM-free; shared with the Worker): per route, section ids in page order, titles, and card kinds.
  - `/`: `rides`, `monthly`, `hourly`, `eve` (the map), `eve-bars`
  - `/station/:slug`: `recovery`, `rides`, `rank`, `monthly`, `hourly`, `data`
  - `/bt`: `traffic`, `monthly`, `flow-map`
  - `/airports`, `/map`: single-section pages
- Heading anchors link `?p=<code>` (`SectionLink`): each section has a one-letter code (`SECTION_CODES`: `?p=h` is the hourly plot), unique across routes so one table decodes any page's, in the app (the spy's `encode` / `decode`) and the Worker. Older `?p=<id>` links still decode, and the app rewrites them to the code at startup (`canonicalSectionSearch`).
- e2e: deep link lands, `#id` is adopted, reader scrolling names the section and clears it at the top, other params survive.

**Done (phase 1).** Deltas from the plan above:
- `use-prms` → `github:runsascoded/use-prms#9f401bc` (`0.5.0-dist.c281ec4`, via `pds gh use-prms`). All e2e pass against the dev server and the built preview, except the network budget, which only the built site meets (3.9 MB / 38 requests; the dev server serves unbundled modules).
- `src/sections.ts`: `SECTION_KEY = 'p'`, a section list per route (`routeSections`), one array per route so the spy re-binds only on route changes (ids repeat across routes: `rides`, `monthly`, `hourly`). Titles and card kinds wait for phase 2.
- Headings (`plot-utils.tsx` `H2` / `H3`) put the id on the `h2` / `h3` itself, link it with `SectionLink` (`href="/?hx=w&hg=d&p=hourly"`: the current view plus the section), and park at `scroll-margin-top: 1em`. They replace `@rdub/base`'s `Heading`, whose id sat on an offset span and linked `#id`. The station page's "Data" heading uses them too; `/bt`'s flow-map heading holds a `<select>`, so it keeps a plain `h2[id]` (spied, not linked).
- `useRevealAtSection` (from crashes) reveals the page once a deep-linked section mounts; `index.html` hides it for `?p=` as well as `#`.
- RidesPlot's "hourly: entries vs. exits" link sets `hg=r` and calls `jumpToSection('hourly')`.
- `e2e/section-spy.spec.ts` replaces `scroll-anchor.spec.ts`: sections per page, `?p=` deep links, `#id` adoption keeping other params, reader scrolling names and clears `?p=`, heading links. Other specs located plots via `//span[@id=…]`; now `//*[@id=…]`.
- The week axis's tick labels get `automargin`, so "Mon–Fri" isn't clipped.
- `use-prms/sections` focuses the section it lands on (`tabindex="-1"`, `data-section-target`), which drew a focus ring around the heading on every `?p=` load; `index.scss` drops the outline for `[data-section-target]:focus` (focus itself stays, for screen readers and Tab).

### 2. Workers + Assets

- `www/wrangler.toml`: `pa-www`, `[env.dev]` → `pa-www-dev`; `[assets]` from `dist`, SPA not-found handling; `run_worker_first` for HTML routes and `/og/*` (data files and hashed assets skip the Worker).
- `www/worker/index.ts`: `env.ASSETS.fetch`, then `HTMLRewriter` stamps title / description / `og:*` / `twitter:*` from `route-meta.ts` plus the section and view. This replaces `vite-route-meta.ts`'s per-route HTML copies.
- `path-data deploy` → `wrangler deploy [--env dev]`.
- Domains, dev first: `dev.pa.hccs.dev` → `pa-www-dev`; then `pa.hccs.dev` → `pa-www` (Workers Custom Domains); then `path.hudcostreets.org` via CF for SaaS on `hccs.dev`, which needs its Google-DNS CNAME repointed. These go in crashes' `infra/` (a spec there, or a direct edit with Ryan's go). Retire the `pa` Pages project after green days.

### 3. Meta

For a page URL, `pageView(url)` → `{ route, section, params }`, where `params` are the canonical card params: only the keys the section's plot reads, defaults dropped, sorted. Then:

- `og:image` → `/og/<kind>.png?<params>`, 1200×630.
- `og:title`: the plot's own title for that view, and the scope ("Avg hourly entries over the week · Grove St").
- `og:description`: a summary computed from the same numbers the card draws (e.g. busiest and quietest hours, and the date range).
- `og:url` keeps the section and the card's params.

### 4. Cards

- Drawn as SVG in the Worker and rasterized with resvg-wasm, as crashes does (copy its `svg.ts` / `render.ts` / `inter-widths.ts` helpers). Dark theme, matching the site; header with the title and subtitle as the page shows them, footer with `pa.hccs.dev` and the data's last month.
- Data: the Worker reads the same parquet files the page plots, from `data.pa.hccs.dev` by their DVC md5 (the build's `vite-plugin-dvc` mapping), with hyparquet. The pure shaping code is shared with the page (`hour-of-week.ts`; the trace-building now inside `HourlyPlot.tsx` moves to a pure module), so a card can't disagree with its plot.
- Cache: `caches.default`, keyed by the canonical image URL plus the Worker version; every data deploy is a new version.
- Fallback: any failure → 302 to `/og.png`, logged. Never a 500 or a broken image.
- `/og/review`: every card kind, in a few views each.

| Section | Card |
|---|---|
| `hourly` | 24h or week axis; by station (stacked), day type, or direction; entries/exits; `ym`, stations, day types |
| `rides` | rides per month, by station or total |
| `monthly` | the monthly plot (bars per year) |
| `eve-bars` | entries vs exits bars per station |
| station pages | that station's `rides` / `recovery` / `rank` |
| `/bt` sections | B&T traffic / monthly |
| maps (`eve`, `flow-map`, `/map`) | pre-rendered captures (hbt), or the default card |
| none | the page's default card (`/og.png`) |

**Done (phase 2).** Built and verified on `wrangler dev` (`pnpm build-and-serve`, port 8859), then deployed as `pa-www-dev` (https://pa-www-dev.hccs-ctbk.workers.dev; no custom domain yet). Deltas from the plan above:
- Deploy: from `www/`, after `pnpm build`: `python3 ../../crashes/infra/hccs-run npx wrangler deploy --env dev` (`hccs-run` loads `CF_HCCS_INFRA_TOKEN` from crashes' `.envrc`, sets the HCCS account). Not in CI yet; `www.yml` still deploys Pages only (`wrangler pages deploy` ignores `wrangler.toml`, which has no `pages_build_output_dir`).
- Stadia map tiles 401 on hosts outside Stadia's domain list (the workers.dev host, `m3:8858`); `dev.pa.hccs.dev` needs adding there before it's a full preview. Cards and meta don't use Stadia.
- `src/hourly-view.ts` holds the hourly plot's params, row parsing, series, title and bar mode, all DOM-free; `HourlyPlot` and the card both draw from it. `defaultYmRange` (`src/ymRange.ts`, from `PathPlots`) and `rangeInData` are shared too.
- Worker: `worker/index.ts` (assets, then `HTMLRewriter` over `description` and `og:{title,description,image,url}`), `worker/og/{routes,hourly,data,dvc,serve,review,svg,render,inter-widths}.ts`. `wrangler.toml` runs the Worker first only for page routes (`/`, `/bt`, `/map`, `/airports`, `/station`, `/station/*`) and `/og/*`; it keeps `vite-route-meta.ts`'s per-route HTML copies (the asset server serves `/bt` from `bt.html`), and stamps the same route meta over them, with URLs on the request's origin.
- Data: the Worker imports `public/{hourly,entries_vs_exits}.pqt.dvc` as text (a `[[rules]]` Text module) and reads both from `data.pa.hccs.dev/.dvc/cache/files/md5/…`, once per isolate (`cf.cacheTtl` 30d: content-addressed). The md5s are baked in at deploy, so a data deploy is a new Worker version, and a new card cache key.
- The home page's default range is a race: `StationsMap` (`hourly.pqt`, through 2026-05) and `EntriesVsExitsBars` (`entries_vs_exits.pqt`, through 2026-11) both report one, and the first wins. The 33 KB EvE file nearly always does, so the card uses its months (`HourlyData.homeMonths`). `hourly.pqt` lags the monthly data, so the hourly plot averaged Dec 2021 – May 2026 while its subtitle said "2021-12 – 2026-11", with day counts through November; its subtitle and day counts now use `rangeInData` (the months the hourly data has in the range), as the card does.
- Meta: `og:title` is the plot's title and the scope ("Avg hourly entries over the week · All PATH stations"); `og:description` is the peaks (the stacked total's busiest and quietest hours, or each grouped series' peak), then the scope, months and day types. `og:url` / the card URL keep only the params the plot reads, defaults dropped, keys sorted, commas literal; a station page's card adds `st=<slug>`.
- Card: 1200×630, dark, Inter (`public/_fonts/`, from crashes), header and subtitle as the page's, footer "PANYNJ data through <hourly data's last month>". Bars as the page stacks or groups them, legend in the page's (reversed) order, the week axis with day dividers and day names under its segments.
- Checked against the page: the default view's 5pm peak (12,096) and 3am low (389), and the week view's Mon–Fri 8am peak (27,393 for `ym=25-06,26-05`), match the plot's trace values. `/og/review` shows 12 views.
- Tests: `worker/og/{hourly,routes,dvc}.test.ts` (vitest), `src/{hourly-view,ymRange}.test.ts`; all e2e pass on the built preview.
- Peak/trough labels: `hourlyMarks` (`src/hourly-view.ts`) picks each day's tallest and shortest bar, and any other peak whose prominence (height over the lowest bar between it and the nearest taller one) is at least ⅓ of the day's tallest: a weekday's PM rush beside its AM one (the 24h axis is one day, the week axis three; stack totals when stacked; each hour's tallest bar when grouped). A quiet hour's magnitude reads off the plot without a log axis. The page puts them in the carrying trace's bar `text` (the grouped 24h view keeps a value on every bar when it has two series); in a group, the trace carrying a trough gets `zorder: 1`, so taller neighbors don't cover its label. Not layout annotations: after pltly's SOLO re-render, `_fullLayout`'s axis `range`s read Plotly's defaults (the bars draw from `_rl`), and Plotly drops annotations as off-axis against them. The card draws the same marks over its bars, with a background-colored halo, and leaves room above the tallest bar for its label. Values use `src/si.ts` on both.
- Day types (`?d=`): the page's plots share one selection of Weekday, Saturday, Sunday and Holiday (codes `w`, `s`, `u`, `h`; `e` is Saturday + Sunday, as older links' Weekend; default Weekday + Saturday + Sunday). Its picker groups Saturday and Sunday under a Weekend checkbox. With both selected, plots read them as one Weekend (`dayCols`: `all.pqt`'s `weekend` columns, its averages per weekend day), unless split.
- Weekend split (`?hw` hourly, `?rw` rides and station pages): BY DAY TYPE with both weekend days selected offers WEEKEND | SAT · SUN (hourly: 24h only, `weekendSplittable`); split, Saturday and Sunday are their own series. The card reads `?hw` and keeps it in its canonical query only where it applies; an empty value prints as a bare key (`?hg=d&hw`), as the page writes it.

**Done (phase 4, part 1): the `monthly` and `eve-bars` cards.** Verified on `wrangler dev` (port 8877, from the `cards` worktree); not deployed. Deltas from the plan above:
- Kinds are the section ids: `/og/monthly.png` (the home page, and station pages: `st=<slug>`) and `/og/eve-bars.png` (home only; a station page has no EvE bars). `?p=m` / `?p=b` links get them; `/station/<slug>?p=b` keeps the route's meta.
- Shared shaping, DOM-free, as `hourly-view.ts`: `src/eve-view.ts` (the payload's parsing, `eveAgg`'s per-station totals and the filter, `eveAxis`'s symmetric ticks, `eveRatio`, `eveDaysLabel`, the title and colors); `EntriesVsExitsBars` and `entries-vs-exits-data.ts` use it (the latter re-exports its types and `dayCountsInRange`, so `HourlyPlot` is untouched). `src/monthly-view.ts` (`all.pqt`'s rows and columns, `monthlySeries`, `monthlyTitle`, `monthlyDayTypesLabel`, `monthlyMetricParam`); `MonthlyPlots` uses it. `yearColor` moves to `src/year-color.ts` (`pltly/plotly`, not `pltly`'s React-laden root); `plot-utils.tsx` re-exports it for `BridgeTunnel`. `signedPct` (`src/si.ts`): the gaps' "+27%", and the cards' changes.
- Params: the monthly card reads `?s` (home), `?d`, and `?m`: the monthly plot follows the rides plot's metric where it's avg or total, and stays at avg for percent of 2019, so `m=p` decodes as avg and drops from the canonical query. The home page's monthly plot also narrows to a station hovered in the rides or hourly plot; a link can't carry a hover, so the card follows `?s`. The EvE card reads `?s`, `?d`, `?ym`; its default range is the page's (`defaultYmRange` over the EvE data's months).
- Meta: `og:title` is the plot's title and the scope, as the hourly card's ("Avg daily rides by month · All PATH stations"; "Entry vs. Exit disparity, by station · Grove Street, Hoboken"). `og:description`: monthly, the last month's value, its change from a year before and from 2019, and the highest month ("Nov 2026: 367k avg daily rides (+17.9% vs Nov 2025; -4.4% vs Nov 2019). Highest: Sep 2017 (405k)."); EvE, the system's totals and gap and the range of the stations' gaps ("268M entries, 301M exits (gap -12.2%). Station gaps: 14th Street -39% to 33rd Street +27%."); then the subtitle.
- Subtitles: the scope (as the hourly card's: all, up to three names, a count, or the station page's), then the monthly plot's day-type label ("Weekday + Weekend (excl. holiday)"), or the months the EvE data has in the range and the page's day counts ("Dec 2021 – Nov 2026 · 1766 days (1244 wkdy + 261 Sat + 261 Sun)"). The EvE page's "system:" totals sit under the card's legend (SI-rounded), with the gap in the ratio's yellow.
- Cards: the monthly plot is grouped bars per year (not lines, as the table had it), in `yearColor`'s dark ramp, the years' legend oldest on top (Plotly's `traceorder` for grouped bars), ~10 value ticks (the page's 50k spacing at ~400k). The EvE card: entries up and exits down on the page's symmetric axis and ticks, the gap as a labelled line on a ±60% axis at right, station names slanted -30° as the page's. `svg.ts` gains `text`'s `rotate`, `circle`, line-and-marker legend swatches, and `yAxis`'s tick count.
- Worker: `routes.ts`'s `PageCard` is a union of the three kinds; `cardQuery` (replacing `hourlyCardQuery`) adds `st=`; `parseCardUrl` reads any `/og/<kind>.png`. `serve.ts`'s `drawCard` loads a kind's data and draws it, for the meta (`index.ts`), the PNG, and `/og/review` (20 views now). `common.ts` holds what the cards share (`CardMeta`, `sortedQuery`, `monthName`, `rangeLabel`, `scopeLabel`, `sourceLabel`; from `hourly.ts`). `data.ts` reads all of `entries_vs_exits.pqt` once (the hourly card's default range takes its months from it) and `all.pqt` (a `public/all.pqt.dvc` import).
- vitest inlines `pltly` (`server.deps.inline`): this dist's modules import each other without extensions, which Node's ESM loader rejects, and `yearColor` imports `pltly/plotly`. Harmless once the pltly swap's dist lands.
- Checked against the page (the built site on `wrangler dev`, which reads the same R2 md5s): EvE default, `ym=25-01,25-12` and `d=su&s=-3w`: station order, each gap label, the axis ticks, and the system's totals and gap (268,322,339 / 301,062,428 / -12.2% → 268M / 301M / -12.2%) match the plot's traces and subtitle. Monthly default: Nov 2026 366,970 (+17.9% vs Nov 2025, -4.4% vs Nov 2019), the high Sep 2017 404,868, and the years' colors (`#b73a51` … `#fcffa4`) match; `/station/grove-street?m=t&p=m`: 457,117 (+11.4%, -10.1%), high Oct 2019 610,815.
- Tests: `src/{eve-view,monthly-view}.test.ts`, `worker/og/{eve,monthly}.test.ts`, `routes.test.ts`'s new kinds and round trips. e2e `day-type-sync`, `legend-interaction`, `pin-sync`, `route-meta`, `section-spy`, `station-page`, `ym-sync` pass (dev server).
- `RidesPlot`'s `stationSubtitle` and `metricParam` (and `StationPage`'s `metricParam`) stayed local here, while the pickers' change to `RidesPlot` was in flight; part 2 merges them.

**Done (phase 4, part 2): `rides`, the station pages' `rides` / `recovery` / `rank`, and `/bt`'s `traffic` / `monthly`.** Verified on `wrangler dev` (port 8871, from the `cards2` worktree); not deployed. Deltas from the plan above:
- Kinds: `/og/rides.png` (the home page, and station pages: `st=<slug>`), `/og/recovery.png` and `/og/rank.png` (station pages only; `st=` required), `/og/bt-traffic.png` and `/og/bt-monthly.png` (`/bt`; prefixed, as `/bt`'s `monthly` isn't the home page's). `?p=r` (home, station), `?p=c` / `?p=k` (station), `/bt?p=t` / `?p=m` get them. `/bt`'s flow map (`?p=f`) keeps the route's static meta, as do `?p=c` / `?p=k` on the home page (no such sections).
- Shared shaping, DOM-free: `src/rides-view.ts` (the rides plot's params, `processRides`, `ridesRows`, `ridesModel`, `ridesTitle`, `dataRanges`, `sumAcrossDayTypes`, `baselineLabel`), `src/station-view.ts` (the station plots' titles and subtitles, `stationRanks`, `BASELINE_YEARS`), `src/rolling-avg.ts` (the 12-month average, rides and B&T), `src/plot-notes.ts`; `RidesPlot`, `StationPage`, `PathPlots` and `baselines.ts` use them. `stationSubtitle` (`src/stations.ts`) and one `metricParam` replace the copies part 1 left; `monthlyMetricParam` gives way to `countMetric` (avg or total; percent reads as avg) over it. `src/bt-view.ts`: `/bt`'s crossings, vehicle types, params, row parsing and series (`trafficSeries`, `stackAvg`, `vs2019Series`, `ezpassSeries`, `monthlyByYear`, `trafficTitle`); `BridgeTunnel.tsx` uses it.
- `/bt` page fixes, found checking the cards against it: `bt-traffic.pqt` pads its last year with zero-count months (Oct–Dec 2026), so the flow map opened on an empty "Dec '26", the vs.-2019 lines fell to 0% past the data, and the traffic average dipped at the end (`trafficRows` now ends at the last month with traffic); the vs.-2019 view drew a "12mo avg" of the crossings' summed ratios (~600%, stretching its axis to 665%; it has no average now); with crossings or vehicle types narrowed, the traffic average summed the hidden series too (~10M on a 0–3.4M axis; now the visible stack's).
- Params: the rides card reads what the rides plot does (`m`, `g`, `s`, `d`, `t`, `b`, `x`, `rm`, `ro`, `rw`). Percent of baseline is always all-time, so drops `t`; `b` / `x` only apply to it; `rm` stays only when the metric allows it and it isn't the default (`ridesModes`); `ro` only when its kind (stations or day types) matches `g`; `rw` only by day type with both weekend days. On a station page: by day type, that station, avg or total (`countMetric`). The recovery card reads `d`, `rw` (the page's recovery plot is always 2020 on, vs. 2017–19, with the default exclusions, so `t`, `b`, `x` don't apply); rank reads `d`. `bt-traffic` reads `m`, `g`, `t` (counts only, as the page's), `c`, `v` (not for E-ZPass, which is by crossing over every vehicle); `c=` / `v=` (none) show all, as the page does. `bt-monthly` reads `c`, `v`.
- Meta: `og:title` is the plot's title and the scope ("Avg PATH rides per day by station · All PATH stations"; "Rank among 13 stations · Grove Street"; "Monthly traffic by crossing · PANYNJ bridges & tunnels"). `og:description`: counts, the last month's total, its change from a year before and from 2019, then the busiest and quietest series (by station or crossing), or each series with its y/y (by day type or vehicle type); shares (% of baseline, of 2019, E-ZPass), each series' last value, or the highest and lowest when there are more than 3; rank, the last month's rank and rides and the best and worst ranks ("Nov 2026: #5 of 13 (457k rides). Highest: #4 (last Aug 2026); lowest: #8 (last Jul 2012)."); `bt-monthly` as the home `monthly` card's ("vehicles", not "avg daily rides": `monthlySummary` takes the unit). Then the scope and span. A station's rides subtitle is the page's (scope · "By day type"); its months are in the description only.
- Cards: rides as lines or a stack per `rm`, the stack with the page's white 12-month average, end labels on day-type lines; x ticks by month for percent and "2020–Present", by year otherwise. The notes' shaded bands (the page's disruptions) aren't drawn. Rank: steps on an inverted #1–#13 axis, in the station's color. B&T: the stacked bars and their average; vs. 2019 as lines with the dashed 100% baseline; E-ZPass as lines with markers, by year. The shares' axes are autoranged (`shareTicks`, round steps around the data), not from 0, as Plotly's are. `worker/og/timeseries.ts` holds the shared time axis (`monthTicks`, `yearTicks`, `valueTicks`, `timeChart`); lines and bars are clipped to the plot (ranges can start mid-bar, or after a series' first point). `svg.ts`: `valueAxis` (inverted axes; `yAxis` wraps it), and `Frame.site` (the header's "PANYNJ Bridge & Tunnel Traffic").
- Data: `data.ts` reads `all.pqt` once for the monthly and rides cards, and `bt-traffic.pqt` / `bt-ezpass.pqt` (`public/*.pqt.dvc` imports) for `/bt`'s.
- Checked against the page (the built site on `wrangler dev`, reading the same R2 md5s), the plots' traces vs. the cards' descriptions and images: home rides default (Nov 2026 366,970 → 367k; WTC 74.4k, 9th Street 7.91k; legend order), `m=t` (5,449,348; +18.9% / -10.2%), `g=d` (Weekday 238,513, Weekend 128,457; +13.4% / +27.3% y/y), `g=d&m=p` (82.3% / 123.5%), `m=p` (Journal Square 109.3%, Newark 68.3%); Grove Street rides (19,151 / 12,489; +5.5% / +22.9%), recovery (86.5% / 132.2%), rank (#5; #4 last Aug 2026, #8 last Jul 2012; `#FECB52`); WTC recovery `d=wsuh&rw` (legend order; the holiday's zero months are on the page too). `/bt` traffic (Sep 2026 9.95M, -2.6% / -3.3%; GWB 4.22M, Bayonne 350k), `c=lh` (2.63M), `m=v` (Bayonne 110.7%, Lincoln 84.7%; 20–160% axis), `m=e` (2024: Outerbridge 93.2%, GWB 87.2%), by-month default (high Aug 2019, 11M) and `c=g&v=t` (396,257, +3.4% / +34.8%; high Jun 2026, 407,848).
- Known differences: the B&T card's average is always white (the page tints it to a solo'd trace's color); the E-ZPass card's footer names the traffic data's last month (Sep 2026), while its series end in 2024.
- `/og/review`: 42 views, all rendering. Main chunk +620 B (950,537 → 951,157); `performance.spec.ts`'s bundle budget fails as on `main` (pltly).
- Tests: `src/{rides-view,station-view,stations,bt-view}.test.ts`, `worker/og/{rides,timeseries,bt}.test.ts`, `routes.test.ts`'s kinds and round trips (`pnpm test:unit`: 200). e2e `day-type-sync`, `legend-controls`, `legend-interaction`, `legend-reorder`, `multi-select`, `pin-sync`, `route-meta`, `section-spy`, `station-page`, `weekend-split`, `ym-sync` pass (dev server).

## Phases

1. Client spy + `use-prms` bump; registry. Also: the week axis clips its "Mon–Fri" tick label.
2. Worker: routes, meta stamping, render, cache, fallback, `/og/review`; the `hourly` card. Verified locally (`wrangler dev`) ✓, deployed to `pa-www-dev` (workers.dev) ✓; `dev.pa.hccs.dev` next.
3. Prod cutover: `pa.hccs.dev`, then `path.hudcostreets.org`.
4. The remaining cards: `monthly` ✓, `eve-bars` ✓, `rides` ✓, the station pages' `rides` / `recovery` / `rank` ✓, `/bt`'s `traffic` / `monthly` ✓ (verified locally; not deployed).

[crashes-section-dogi]: ../../crashes/specs/section-dogi.md
[crashes-wa]: ../../crashes/specs/workers-assets-and-map-ogi.md
[disky-sections]: ../../../disky/specs/done/use-prms-sections.md
