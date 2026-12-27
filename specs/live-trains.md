# Live PATH trains, and an archive for replays

**Status:** Phase 1 is live: the archive starts 2026-12-27 17:11 UTC. Phase 2 (trains from predictions) is in progress.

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

**Phase 1b: health.** A check that posts to the repo's Slack channel when no minute has landed for 10 min, and replies when minutes resume. It probably belongs in `path-clock`, which already runs every minute and talks to Slack.

## Phase 2: trains from predictions

Pure functions in `www/src/live/`, used by the map and by the builders of derived tables.

- **Lines:** each line and direction has an ordered list of stations, with the scheduled running time between each pair, from PATH's GTFS. A prediction's line is its `lineColor` plus `target`.
- **Chaining a snapshot into trains:** walk each line's stations in order. A prediction at station *b* with ETA *e* is the same train as one at the previous station *a* with ETA ≈ *e* − T(*a*, *b*). One that matches nothing at *a* is a train between *a* and *b*, a fraction 1 − *e*/T(*a*, *b*) of the way along.
- **Tracking over time:** the same train should show up in the next snapshot, its ETAs lower by the time that passed. Tracking covers what a single snapshot can't:
  - Running into a terminal, which lists only departures: extrapolate from when the train left the previous station.
  - Dwell times.
  - Observed arrival times: the moment a train's ETA at a station runs out, or it drops off the list.
- **Tests:** on real snapshots from the archive, with expectations checked by hand against a train or two followed through a few minutes.

## Phase 3: live map

- **`/api/live`** on `pa-www`: `ridepath.json` through a ≤10 s subrequest cache, plus the last few minutes from the archive, so a client can track trains from its first frame.
  - Avoid `caches.default` for this. njt found that on `hccs.dev` a cache hit's `max-age` comes back as the zone's 4 h Browser Cache TTL (njt `7b8deea`).
  - Clients fetch with `cache: 'no-store'`.
- **Map:** Leaflet, which the site already uses (`StationsMap.tsx`). Trains are dots on the lines' GTFS shapes, in line colors, moved every second by their ETA countdown. Clicking a train shows its line, destination and next stops.
- **Where:** its own page (`/live`) to start. Whether it also goes at the top of the home page is an open question (njt put its live buses there).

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
