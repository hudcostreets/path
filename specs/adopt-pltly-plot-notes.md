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
