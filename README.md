# PATH ridership stats

Cleaned + plotted [PANYNJ][PA data] PATH faregate + hourly ridership.

**Live site:** [pa.hccs.dev](https://pa.hccs.dev/)

![PATH faregate entries (green) and exits (orange) per station, animated through 24 hours, 2025 avg](https://data.pa.hccs.dev/pie-map-24h.gif)

## Data

- [`data/all.pqt`] — per (month, station): total + avg-per-day for weekday / Sat / Sun / weekend (Sat + Sun) / holiday
- [`data/all.xlsx`] — Excel copy of the above
- [Google Sheet]
- `data/YYYY-hourly.pqt` — per (station, hour, month), avg per weekday / Sat / Sun / holiday
- `www/public/entries_vs_exits.pqt` — per (ym, station), avg entries + exits per day-type
- `www/public/hourly.pqt` — the browser-served hourly parquet (zstd, int32-downcast)

[pa.hccs.dev/data](https://pa.hccs.dev/data) lists each dataset (what it covers, where it comes from, links), beside NJ Transit's from [njt.hccs.dev](https://njt.hccs.dev/data). Its rows are [`www/src/catalog.ts`](www/src/catalog.ts), served at `/catalog.json` ([tk-catalog]'s format) for other sites' Data pages.

Larger artifacts (parquets, PDFs, the pie-map GIF/MP4) are DVX-tracked (`.dvc` pointers in git, blobs on R2); `dvx pull` fetches the current versions.

## Pipeline

The daily [`daily.yml`][daily-workflow] cron (10:00 UTC):

1. `path-data refresh` — download the latest [PANYNJ ridership PDFs][PA data] (commits any that changed)
2. `dvx run --commit --push each` — re-parse changed years and rebuild derived artifacts (`path-data monthly -y YYYY`, `path-data parse-hourly -y YYYY`, `path-data combine`, `path-data combine-hourly`, `path-data entries-vs-exits`, B&T), committing and pushing each stage as it completes
3. `www/deploy.dvc` → `path-data deploy` — rebuild and deploy the site, iff a `www/public` artifact changed
4. `www/announce.dvc` → `path-data announce` — post "new data" to Slack, only after a successful deploy
5. `path-data daily-report` — a line in the "no new data" Slack thread, or a failure alert

Slack posts go to #path-data-bot (HCCS workspace) as the "PATH Data" app ([`slack-manifest.yml`]), via `$SLACK_BOT_TOKEN` (repo Actions secret) and `$SLACK_CHANNEL_ID` (repo variable). Quiet days stay quiet: a stretch without new data gets one thread, "Latest: PATH Nov '26, B&T Sep '26. Polled Nx, last …", whose log reply gains a line per run ("Dec 16, 5:40 AM · No new data", linking the run). Both are edits, which notify no one; a log past 3,000 characters, or one a person has replied after, continues in a new reply. Its avatars are in [`www/public/slack/`]; after editing an SVG there, re-render its PNG: `rsvg-convert -w 1024 icon.svg -o icon.png`.

Local dev:

```bash
git clone https://github.com/hudcostreets/path
cd path
pip install -e .
path-data --help
```

Web frontend lives at [`www/`](www/) — Vite + React + [pltly] (its SVG renderer) + Leaflet, deployed as a Cloudflare Worker with static assets ([pa.hccs.dev]; [`www/wrangler.toml`](www/wrangler.toml): the Worker stamps per-page OG meta and draws the section cards) via [`.github/workflows/www.yml`][www-workflow] (`path-data deploy`) on any push touching `www/**`.

## Bridge & Tunnel

Same repo also serves [/bt](https://pa.hccs.dev/bt) — PANYNJ B&T traffic (Lincoln + Holland tunnels, GWB, Bayonne + Goethals + Outerbridge). Merge per-year `traffic-e-zpass-usage-*.pdf` into one PDF for parsing:

```bash
gs -o merged.pdf \
   -sDEVICE=pdfwrite \
   -dPDFFitPage \
   -g12984x10033 \
   -dPDFSETTINGS=/prepress \
   traffic-e-zpass-usage-20*
```

(cf. [SO](https://stackoverflow.com/a/28455147/544236))


[tk-catalog]: https://github.com/hudcostreets/tk/tree/main/js/packages/tk-catalog
[`data/all.pqt`]: data/all.pqt
[`data/all.xlsx`]: data/all.xlsx
[PA data]: https://www.panynj.gov/path/en/about/stats.html
[Google Sheet]: https://docs.google.com/spreadsheets/d/1HMrVNcRzYryUtI5mnPc5K5hrt2UT1w78MwzexXinqys/edit
[daily-workflow]: .github/workflows/daily.yml
[pa.hccs.dev]: https://pa.hccs.dev
[pltly]: https://github.com/runsascoded/pltly
[www-workflow]: .github/workflows/www.yml
[`slack-manifest.yml`]: slack-manifest.yml
[`www/public/slack/`]: www/public/slack/
