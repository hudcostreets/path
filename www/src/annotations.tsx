/** Hand-curated notes on service disruptions that explain anomalies in the
 *  monthly ridership data (e.g. WTC weekend ridership doubling while the
 *  33rd St line was closed on weekends), drawn by pltly's plot notes: shaded
 *  month ranges with numbered markers on time-series plots, and the notes'
 *  text below the plot, opened by hovering or clicking a marker (or a month a
 *  note covers), or all at once from the summary line.
 *
 *  A note is shown only when the plot includes one of its `dayTypes` and one
 *  of its `stations`, and its months overlap the plotted range.
 *
 *  The same station × month × day-type cells are excluded (by default) from
 *  "Recovery" (% of pre-COVID) baselines; see `noteExclusions`. */
import { withNotes as withNoteLayers } from "pltly/plotly"
import { PlotNotes, type NotesState } from "pltly/react/svg"
import { Param, useUrlState } from "use-prms"
import { useActions } from "use-kbd"
import { PLOT_NOTES, type DisruptionNote } from "./plot-notes"
import { NoNativeTitles } from "./Tooltip"

/** `?A` (valueless) hides annotations; default: shown (param omitted) */
const showNotesParam: Param<boolean> = {
  encode: v => v ? undefined : '',
  decode: e => e === undefined,
}

export function useShowNotes(): [boolean, (v: boolean) => void] {
  const [show, setShow] = useUrlState<boolean>("A", showNotesParam)
  useActions({
    'notes:toggle': {
      label: 'Toggle annotations (service disruptions)',
      group: 'Controls',
      defaultBindings: ['a'],
      handler: () => setShow(!show),
    },
  })
  return [show, setShow]
}

const parseMonth = (m: string): Date => {
  const [y, mo] = m.split('-').map(s => parseInt(s))
  return new Date(y, mo - 1, 1)
}

/** Notes relevant to a plot showing `stations` × `dayTypes`, over months
 *  `[from, to]` (inclusive; omit for all time). */
export function relevantNotes(
  stations: readonly string[],
  dayTypes: readonly string[],
  range?: [Date, Date],
): DisruptionNote[] {
  return PLOT_NOTES.filter(n =>
    n.dayTypes.some(dt => dayTypes.includes(dt))
    && n.stations.some(s => stations.includes(s))
    && (!range || (parseMonth(n.x0) <= range[1] && parseMonth(n.x1) >= range[0]))
  )
}

/** Stable 1-based number for `n`, shared by plot markers and `DisruptionNotes`
 *  lists (so one list can serve several plots on a page). */
export const noteNum = (n: DisruptionNote) => PLOT_NOTES.indexOf(n) + 1

/** `layout` with `notes`' bands (each month a note covers, ±½ month around its point) and numbered markers (`noteNum`),
 *  clipped to the plot's x range. */
export function withNotes<L extends object>(layout: L, notes: readonly DisruptionNote[], dark: boolean): L {
  return withNoteLayers(layout, notes, { period: 'month', marker: 'number', number: noteNum, dark })
}

/** The open notes' text, numbered as the plots' markers, under a summary line that opens or closes them all. `state`:
 *  `useNotes(notes)`, whose `handlers` go on each plot drawing `notes`, so hovering a marker or a month a note covers
 *  opens it, and clicking a marker pins it. Always
 *  one line while notes are shown (`show`), whatever `state` holds: selection changes (e.g. pinning a legend item)
 *  then never shift the plots below. */
export function DisruptionNotes({ state, show, dark }: { state: NotesState<DisruptionNote>, show: boolean, dark: boolean }) {
  if (!show) return null
  const { notes } = state
  return (
    // pltly's note headers have native `title`s ("Pin open" / "Unpin")
    <NoNativeTitles>
      <PlotNotes
        state={state}
        number={noteNum}
        dark={dark}
        className="plot-notes"
        summary={`Notes on service disruptions (${notes.map(noteNum).join(', ')})`}
        empty="No service-disruption notes for this view"
      />
    </NoNativeTitles>
  )
}
