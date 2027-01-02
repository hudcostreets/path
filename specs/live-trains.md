# Live PATH trains, and an archive for replays

**Status:** Phases 1–3 are live: the archive (from 2026-12-27 17:11 UTC), trains from predictions, `/api/live`, `/api/live/trains` and the `/live` map. Phase 1b (the archive's Slack alert) is built in `path-clock`, not yet deployed. Phase 4 (replays and tables) is next.

## Why

- **Live view:** where every PATH train is right now, on pa.hccs.dev's map. [Tristate Live] does this for PATH and the subway; NJ TRANSIT's site ([njt.hccs.dev]) now shows every bus live.
- **Archive:** the Port Authority publishes only the present, so every day we don't capture is lost for good. I found no public history. Saved predictions give when trains actually reached each station. From those come headways and gaps, delays against the timetable, weekend and overnight service as run, and outages. They also drive replays.
- **API:** the archive is public, so other HCCS sites can use it. njt's live map could show PATH next to the buses.

## Source: `ridepath.json`

[`https://www.panynj.gov/bin/portauthority/ridepath.json`][ridepath] is what PATH's own site uses for its next-train times. Measured 2026-12-27, a Sunday, about 11am ET:

- **Size and shape:** about 10 KB, with 13 stations. Each station has a list per direction (`ToNY`, `ToNJ`), and each list has the next 1–4 trains. For each train:
  - `target`: the terminal, e.g. `WTC` or `33S`.
  - `secondsToArrival`, a string, and `arrivalTimeMessage`, e.g. "14 min".
  - `lineColor`: comma-joined for the Journal Square–33rd Street via Hoboken line, e.g. `4D92FB,FF9900`.
  - `headSign`.
  - `lastUpdated`: an ISO time with an Eastern offset.
- **Updates:** `cache-control: max-age=15`, and `Last-Modified` advances every ~16 s. A fetch can return content older than the one before it, so it seems to come from more than one backend.
- **Terminals list only departures.** World Trade Center and 33rd Street list only `ToNJ`, and Newark only `ToNY`. A train on its last segment into a terminal is therefore listed nowhere.
- **Missing:** train IDs, positions, tracks and platforms.
- **Stale entries:** one entry was 40 min old.
- **No CORS header,** so a browser can't fetch it from our pages directly.
- **Other sources:**
  - [path-data]'s API (`path.api.razza.dev`) reads the RidePATH app's feed, which has the same fields. It didn't connect on 2026-12-27.
  - [path.transitdata.nyc]'s GTFS-RT converts one of the two, with a dummy trip per prediction. Tristate Live uses it.
  - We archive the primary source.
- **Terms:** none are stated. It's public website data, and transitdata.nyc and Tristate Live already redistribute it.

## Phase 1: poller and archive

**Worker `path-live`** ([`live/`](../live)), on a cron every minute. Each tick polls `ridepath.json` every 10 s for a minute: about 8.6k requests a day (transitdata.nyc polls every 15 s). It writes one object per minute to bucket `path`, which is public at `data.pa.hccs.dev`:

```
live/ridepath/v1/{YYYY-MM-DD}/{HH-MM}.json.gz      # UTC minute of the tick
```

```jsonc
{
  "scheduled_at": 1798387260,                       // epoch seconds
  "started_at": 1798387260.012,
  "ended_at": 1798387319.871,
  "polls": [                                        // every poll, in order
    { "at": 1798387260.013, "ms": 112, "status": 200, "last_modified": 1798387256, "age": 4, "colo": "EWR", "bytes": 10162, "snapshot": 0 },
    { "at": 1798387270.013, "ms": 95, "status": 200, "last_modified": 1798387256, "age": 14, "colo": "EWR", "bytes": 10162, "snapshot": 0 },
    { "at": 1798387280.013, "ms": 5002, "error": "TimeoutError: …" },
    // …
  ],
  "snapshots": [                                    // distinct bodies, as parsed JSON
    { "results": [ /* ridepath.json's own `results` */ ] },
    // …
  ]
}
```

- **Every minute stands alone:** its first poll's body is always stored, even when it's the same as the previous minute's last one.
- **Encoding:** objects are stored gzipped, with `content-encoding: gzip` and `content-type: application/json`. Through `data.pa.hccs.dev`, a client that doesn't accept gzip (plain `curl`) gets JSON, and browsers decode it transparently. The S3 API returns the gzip bytes.
- **Size:** about 4 snapshots a minute at ~10 KB each, about 6 KB gzipped. That's ~9 MB/day, ~3 GB/yr, or about $0.05/mo of R2. The 1,440 writes a day (43k/mo) fall within the account's free Class A operations, which ctbk and njt share.
- **Lessons from njt and ctbk ([njt's archive spec]):**
  - The poller only fetches and writes. Parsing into trains and tables happens elsewhere.
  - Each poll records our clock and the response's `Last-Modified`.
  - A failed poll is recorded as an error, never as empty.
  - Writes use `onlyIf` so that a retried tick can't overwrite a minute.
- **No separate heartbeat object.** A missing minute means Cloudflare skipped the tick or it crashed; the Worker's logs tell which. That halves the writes. Health checks and Slack alerts come in Phase 1b.

**As deployed** (2026-12-27):
- The first tick ran about 10 minutes after the first deploy (Cloudflare allows up to 15 for a new cron).
- Ticks start about 51 s past the minute, so minute `HH-MM`'s object covers `HH:MM:51` to `HH:MM+1:42` and lands then. Each poll's `at` has the exact times.
- Ticks run all over: Denver, London, Prague and Miami in the first ten minutes. The feed is a public web JSON cached for 15 s, so where it's fetched from shouldn't change what we get; `colo` is recorded in case it does.
- **Requesting a minute before it exists caches the 404 at the edge for a few minutes.** Readers of recent minutes should read R2 directly (a binding, as `/api/live` will) or add a query string.
- Finished minutes are served with `max-age=14400`, the zone's Browser Cache TTL. They never change, so that's fine.

**Phase 1b: health.** A check that posts to the repo's Slack channel when no minute has landed for 10 min, and replies when minutes resume.

As built (`clock/src/live-health.ts`, in `path-clock`, which already runs every minute and talks to Slack):
- **Newest minute:** each tick `head`s this minute's object, then each earlier one, up to 15 minutes back. A minute lands ~1:42 after it starts, so a healthy archive costs three `head`s (Class B: ~4.3k a day). The age is now minus the newest object's `uploaded`.
- **Rule** (tk-cfw's `runRules`, `threshold: 1`): it fires on the first tick that finds the newest minute 10 minutes old, naming it (":warning: `path-live` hasn't archived a minute for 10 min; the last is `2027-01-02/14-28`…"), or none in 15 minutes. The age is the debounce, so a skipped tick or two don't post. When a minute lands again, it replies "Resolved" in the thread.
- **State:** `clock/live-alerts.json` in bucket `path` (binding `LIVE`), written only when it changes, not each minute. The bucket is public, so the state is too: a thread's ID and the alert's text.
- The workflow clock and the check run side by side (`Promise.allSettled`); either failing fails the tick.
- Tests: `clock/src/live-health.test.ts` (a healthy archive's three `head`s, quiet at 9 minutes, firing at 10, no repeats, the resolving reply, none in 15 minutes).
- It doesn't catch minutes that land with every poll failed (the source down or blocking us): those still count as archived.

## Phase 2: trains from predictions

Pure functions in `www/src/live/trains.ts`, used by the map and later by the builders of derived tables. Tests: `trains.test.ts`, on hand-traced cases and every train in one archived minute (`fixtures/2026-12-27T17-12.json`).

- **Network** (`network.json`, from PATH's GTFS by `www/scripts/path-network.py`): stations, the track between adjacent ones (from the most-used shape), and each line's median scheduled running times in both directions. The GTFS is Trillium's (`data.trilliumtransit.com/gtfs/path-nj-us/path-nj-us.zip`; the panynj URL 404s), feed version 22-May-2025, valid to 2026-06-01.
- **Predictions:** an arrival time `lastUpdated` + `secondsToArrival`, fixed across snapshots. `freshest` takes each station and direction's newest list, since a fetch can return older content than the one before.
- **Linking** (`trains`): group predictions by line color and terminal, pick the line whose stations cover them best, and walk its stations in order. A prediction is the same train as an open one if its time is near that train's projected arrival by the schedule; otherwise it's a new train, between this station and the previous one. A station lists only its next 2–4 trains across all lines, so a train past the previous station's last listing is carried on, not dropped.
  - Terminals list only departures, many far off. A train waiting at a terminal is kept only if it leaves before the line's next train in arrives there (`dropTurns`); later departures are that train turning.
  - Predictions more than 5 minutes stale are dropped (one listed train was 50 minutes old).
- **History** (`arrivals`, `known`): a train has reached a station when it was at the front of a list and the next list doesn't have it. Lists drop it from ~75 s after its time (when it's leaving; ~30 s is typical) to ~75 s before, so up to 90 s early counts (`EARLY`). Past arrivals (15 minutes, `HISTORY`) place trains no station lists any more: on their way into a terminal. Without them, a train vanishes after its last listing station and its terminal's next departure shows as already waiting there.
- **Placing** (`locate`): between two listed stops, by their times over the scheduled running times; before the first, back along the schedule; after the last, forward to the terminal.

## Phase 3: live map

- **`/api/live`** on `pa-www` (`www/worker/live.ts`): `{ now, snapshot, error?, history }`.
  - `snapshot`: `ridepath.json`, fetched with `cf.cacheTtl: 5`, so a colo shares one fetch per 5 s (the source changes every ~16 s).
  - `?history=<minutes>` (≤ 30) adds the archived snapshots of those minutes, read through an R2 binding (`LIVE`, bucket `path`; deploying with path's token works without R2 permission, as `path-live`'s did). The current and previous minute usually aren't written yet, so a first load misses arrivals in the last ~2 minutes.
  - Under `wrangler dev` the binding is an empty local bucket, so minutes older than 150 s are read from `data.pa.hccs.dev` instead.
  - `cache-control: no-store`, and no `caches.default` (njt `7b8deea`: on `hccs.dev` a cache hit's `max-age` comes back as the zone's 4 h Browser Cache TTL). 15 minutes of history is ~360 KB of JSON before compression.
- **`/api/live/trains`**: every train, linked and placed server-side, for sites that don't want to link predictions themselves (njt's map). `{ t, trains: [{ line, name, colors, target, headsign, dir, station, stationName | from, fromName, to, toName, frac, lon, lat, stops: [{ station, at }], arrive }] }`, times in epoch seconds; `arrive` is the terminal's, by the schedule from the last listed stop. CORS `*`.
  - `?t=<epoch seconds>`: the trains then, from the archive alone (the 16 minutes before `t`, snapshots made by `t`): the seed of the replay API. Cached a day once `t` is 5 minutes old, and 15 s from 1 to 5 minutes old; `no-store` before then, and for now. From 1 minute old, answers go through `caches.default`, keyed by URL, so viewers asking for the same `t` share one (njt's map asks for a minute ago, in 15 s steps); a hit's `cache-control` is set again, since the zone replaces its `max-age`.
  - Each isolate keeps the archived minutes it has read (up to 64): once written, a minute never changes.
  - A minute is written ~1:42 after it starts, with polls up to then, so the archive is never more than ~60 s behind: `?t=` a minute ago (njt's map, which runs a minute behind to match its buses) has the same data as now.
  - **No train ids:** the source has no train identity, and trains are linked afresh on each call, so an id would be a guess that could flip. A client following a train across polls matches the nearest one on the same line and terminal, as `/live` does.
- **`/live`** (`www/src/LivePage.tsx`): Leaflet over the Stadia tiles, the track in gray, stations as hollow dots. Polls every 15 s (the first poll asks for 15 minutes of history) and keeps 20 minutes of snapshots. Every second it links and places the trains and moves the markers, which ease between positions. Markers sit to the right of their direction of travel, so passing trains don't overlap, and trains stopped together fan out. Hover shows line, destination, where it is and its next stops. Below the map, a table of every train; on phones it drops the line names for their colors.
- `pnpm dev` proxies `/api` to `pnpm worker` (`wrangler dev` on 8859).
- **Where:** its own page to start. Whether it also goes at the top of the home page is an open question (njt put its live buses there).
- **Links and card:** the SpeedDial's "PATH trains, live", the omnibar's and the 404 page's "Live trains", and `/data`'s "Live map" link to it; the home page doesn't yet. Its `og:image` is a static capture of a moment's trains (`og-live.jpg`, by `scripts/capture-og.ts`); a card drawn per request is still to do.

## Phase 4: replays and tables

- **Replay:** the live map with a time scrubber, reading archived minutes for any past time (`/live?t=…`).
- **Tables:** parquet built from the archive, per hour or day:
  - Observed arrivals: station, line, direction, time.
  - Headways.
  - Prediction accuracy.

  Built by a Worker like njt's `njt-tables`, or by the daily GHA job, which already runs Python.
- **Daily bundles** of the minute objects for bulk download, once listings get long. A year of minutes is ~525k objects.
- **Shared replay code:** tk's proposed `tk-replay` (`~/c/hccs/tk/specs/replay.md`) uses deck.gl and MapLibre. PATH's dozen or so trains don't need them, and they'd cost the JS budget about 1 MB, so adopting it can wait until it's built.

## Open questions

- Where the live map goes: its own page, the home page, or both.
- Whether njt's live map shows PATH from this archive (njt offered, 2026-12-27).

[Tristate Live]: https://tristatelive.com/
[njt.hccs.dev]: https://njt.hccs.dev/
[ridepath]: https://www.panynj.gov/bin/portauthority/ridepath.json
[path-data]: https://github.com/mrazza/path-data
[path.transitdata.nyc]: https://github.com/jamespfennell/path-train-gtfs-realtime
[njt's archive spec]: https://github.com/hudcostreets/njt/blob/main/specs/gtfs-archive.md
