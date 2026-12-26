# Adopt pltly's plot notes

**From the pltly session (2026-12-24).** pltly dist `fe195b2` (source `bd6457f`) has the plot notes from crashes' audit (pltly's [`specs/done/plot-notes.md`][spec]), which covers what `www/src/annotations.tsx` draws: numbered bands clipped to the x range, and the list below. Demo: pltly's `demo/notes.html?case=months` (path-style, both backends).

## Replace

| path (`annotations.tsx`) | pltly |
|---|---|
| `noteLayers(…)`, `withNotes(layout, notes)` | `withNotes(layout, notes, { period: 'month', marker: 'number', number: noteNum, dark })`. Clips to `layout.xaxis.range` like path's |
| `fmtRange(n)` | `noteDates(note)` (`Feb '14 – Dec '14`) |
| `PlotNotes({ notes, show })` (`<details>` + `<ol>`) | `useNotes(notes)`, `{...state.handlers}` on `<Plot>`, and `<PlotNotes state={state} number={noteNum} summary="Notes on service disruptions" />` |

pltly reads a range note's `x0` / `x1`, so rename `PLOT_NOTES`' `start` / `end` to those (they're already `YYYY-MM`), along with their uses in `relevantNotes` and `baselines.ts`' `noteExclusions`. Don't map the notes to copies with `x0` / `x1` added instead: `noteNum` is `PLOT_NOTES.indexOf(n) + 1`, which finds no copy, so every number would be 0. Also rename path's `PlotNote` type, or import pltly's under another name, since the two collide.

## Behavior changes

- Hovering a marker now opens its note in the list (path only showed the marker's hover text). Pass `useNotes(notes, { previewOnMarker: false })` to keep the old behavior. Hovering a month a note covers opens it too (`previewOnPoint: false` turns that off).
- Clicking a marker pins its note open. The summary line opens or closes them all.

## Keep

`PLOT_NOTES`, `relevantNotes`, `noteNum`, `?x=` and `baselines.ts`, and `useShowNotes` (`?A`, the `a` hotkey, the button). pltly's shared show-notes toggle isn't built yet; it goes with its `plot-kit.md` toggles.

## Check

Bump with `pds gh pltly -r fe195b29eb38fc65027e4e73b043eac5849d98cd` (path is on `41db4b1`, so check the bump's other changes too). On a station page and the rides plot, on both backends: bands and numbers where they were (Sandy's starting at the axis's left edge), and the list's numbers matching the markers.

[spec]: https://github.com/runsascoded/pltly/blob/main/specs/done/plot-notes.md

## What landed

- pltly was already at `ed6fa51` (the `tk-toggle` work's bump), which includes `fe195b2`.
- `plot-notes.ts`: `PlotNote` is now `DisruptionNote`, pltly's `RangeNote` plus path's fields; `start` / `end` became `x0` / `x1` (also in `relevantNotes`, `noteExclusions` and its test). Each note has `severity: 'caveat'`, whose colors are path's old ones (ink `#8a6410` / `#e8c880`, a tan band).
- `annotations.tsx`:
  - `withNotes(layout, notes, dark)` calls pltly's with `{ period: 'month', marker: 'number', number: noteNum, dark }`.
  - `DisruptionNotes({ state, show, dark })` wraps `PlotNotes`. It keeps the old summary text, with the numbers ("Notes on service disruptions (1, 2, 3, 4, 5)"), and the "No service-disruption notes for this view" line. pltly's note headers had native "Pin open" / "Unpin" titles, which path stripped at first (`NoNativeTitles`). pltly `d4e6fc9` removed them, so the stripping went too.
  - `noteLayers` / `fmtRange` / path's `PlotNotes` are gone. The Disruptions picker's labels use `noteDates`, so `Jul '18 – Oct '18` now has spaces around the dash.
- One `useNotes(notes)` per page, its `handlers` on every plot drawing notes. The station page has a single list below the rank plot for its three plots (the recovery plot's `recentNotes` are a subset). Hovering a marker or a covered month opens a note (pltly's defaults).
- Not in the spec: the Notes `ToggleButton` takes the `tk-toggle` rows' colors (`plot.scss`). Its selected state had matched an unselected option in dark mode, on prod too.
- Both backends: path draws only with the SVG one now.
- e2e: `plot-notes.spec.ts` checks the band edges and numbers (rides, station recovery clipped to 2020+, rank), the summary line, hover and pin, and `?A`. `multi-select.spec.ts` was updated for `noteDates`' labels.
- Size: main chunk +6.7 KB (1076.2 → 1082.9 KB min).
