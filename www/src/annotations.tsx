/** Hand-curated notes on service disruptions that explain anomalies in the
 *  monthly ridership data (e.g. WTC weekend ridership doubling while the
 *  33rd St line was closed on weekends). Rendered as shaded x-ranges with
 *  numbered markers on time-series plots, plus a numbered list below the plot.
 *
 *  An annotation is shown only when the plot includes one of its `dayTypes`
 *  and one of its `stations`, and its months overlap the plotted range.
 *
 *  The same station × month × day-type cells are excluded (by default) from
 *  "Recovery" (% of pre-COVID) baselines; see `noteExclusions`. */
import type { Annotations, Layout, Shape } from "plotly.js"
import { Param, useUrlState } from "use-prms"
import { useActions } from "use-kbd"
import { DAY_TYPES, WEEKEND, type DayType } from "./dayTypes"
import { STATIONS, HOB_33 } from "./stations"
import { isDark } from "./ThemeContext"
import { noteExclusions } from "./baselines"

export type PlotNote = {
  id: string
  /** Stable 1-char code, for `?x=` (which notes' months to exclude from "Recovery" baselines) */
  code: string
  /** First and last affected months, `YYYY-MM` (inclusive) */
  start: string
  end: string
  title: string
  body: string
  /** The day types the disruption affected. */
  dayTypes: DayType[]
  stations: readonly string[]
  refs: { label: string, url: string }[]
}

const UPTOWN = HOB_33.filter(s => s !== "Hoboken")

export const PLOT_NOTES: PlotNote[] = [
  {
    id: "sandy",
    code: "s",
    start: "2012-11",
    end: "2013-02",
    title: "Hurricane Sandy",
    body: "Sandy flooded PATH's Hudson River tunnels and several stations (Oct 29, 2012). Service was restored in stages; Hoboken, Exchange Place, and WTC were the slowest to return, and WTC and Exchange Place were also closed on some weekends into early 2013.",
    dayTypes: [...DAY_TYPES],
    stations: STATIONS,
    refs: [],
  },
  {
    id: "wtc-exp-2014",
    code: "e",
    start: "2014-02",
    end: "2014-12",
    title: "WTC, Exchange Place closed most weekends",
    body: "WTC and Exchange Place were closed on most weekends in 2014, for Sandy repairs and Positive Train Control installation. Weekend service resumed Dec 20, 2014.",
    dayTypes: [...WEEKEND],
    stations: ["WTC", "Exchange Place"],
    refs: [{ label: "CBS", url: "https://www.cbsnews.com/newyork/news/weekend-path-service-resumes-at-exchange-place-world-trade-center" }],
  },
  {
    id: "uptown-2016",
    code: "u",
    start: "2016-08",
    end: "2016-12",
    title: "33rd St line closed weekends",
    body: "Weekend service on the 33rd St line was suspended (Aug–Dec 2016) for signal upgrades. PATH ran Hoboken–WTC trains plus shuttle buses from WTC, so WTC weekend ridership roughly doubled (Exchange Place's rose ~40%), while Hoboken's and Newport's fell. Full weekend service resumed Dec 24.",
    dayTypes: [...WEEKEND],
    stations: [...UPTOWN, "Hoboken", "Newport", "Exchange Place", "WTC"],
    refs: [{ label: "CBS", url: "https://www.cbsnews.com/newyork/news/weekend-path-service-suspended" }],
  },
  {
    id: "uptown-2018",
    code: "p",
    start: "2018-07",
    end: "2018-10",
    title: "33rd St line closed weekends (PTC)",
    body: "Weekend service on the 33rd St line was mostly suspended (Jul–Oct 2018) for Positive Train Control work, and Hoboken–WTC trains didn't run on weekends. WTC and Exchange Place absorbed many of those riders.",
    dayTypes: [...WEEKEND],
    stations: [...UPTOWN, "Hoboken", "Newport", "Exchange Place", "WTC"],
    refs: [{ label: "Wikipedia", url: "https://en.wikipedia.org/wiki/Journal_Square%E2%80%9333rd_Street_(via_Hoboken)" }],
  },
  {
    id: "wtc-2019",
    code: "w",
    start: "2019-01",
    end: "2020-12",
    title: "WTC closed most weekends",
    body: "WTC was closed on weekends (except major holiday weekends) from Jan 5, 2019 through Dec 2020, for Sandy tunnel repairs; Newark–WTC trains ended at Exchange Place.",
    dayTypes: [...WEEKEND],
    stations: ["WTC", "Exchange Place"],
    refs: [{ label: "Mass Transit", url: "https://www.masstransitmag.com/rail/infrastructure/article/21039277/sandy-storm-repairs-remove-paths-wtc-station-from-service-during-weekends-in-2019-and-2020" }],
  },
]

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

/** `?x=`: codes of notes whose months are excluded from "Recovery"
 *  baselines. Default (omitted): all notes; `?x=` (empty): none. */
const ALL_NOTE_CODES = PLOT_NOTES.map(n => n.code)
export const exclNotesParam: Param<string[]> = {
  encode(codes) {
    if (ALL_NOTE_CODES.every(c => codes.includes(c))) return undefined
    return ALL_NOTE_CODES.filter(c => codes.includes(c)).join('')
  },
  decode(e) {
    if (e === undefined) return [...ALL_NOTE_CODES]
    return ALL_NOTE_CODES.filter(c => e.includes(c))
  },
}

export const DEFAULT_EXCLUSIONS = noteExclusions(PLOT_NOTES)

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
): PlotNote[] {
  return PLOT_NOTES.filter(n =>
    n.dayTypes.some(dt => dayTypes.includes(dt))
    && n.stations.some(s => stations.includes(s))
    && (!range || (parseMonth(n.start) <= range[1] && parseMonth(n.end) >= range[0]))
  )
}

/** Stable 1-based number for `n`, shared by plot markers and `PlotNotes`
 *  lists (so one list can serve several plots on a page). */
export const noteNum = (n: PlotNote) => PLOT_NOTES.indexOf(n) + 1

/** Plotly shapes (shaded month ranges) + numbered markers for `notes`. Data
 *  points sit on the 1st of each month, so each band spans ±½ month around
 *  its first and last points. Bands are clipped to `xRange` (when the plot
 *  has one), so each marker stays centered over the visible part. */
export function noteLayers(
  notes: PlotNote[],
  xRange?: [number, number],
): { shapes: Partial<Shape>[], annotations: Partial<Annotations>[] } {
  const dark = isDark()
  const fill = dark ? 'rgba(232, 200, 128, 0.10)' : 'rgba(200, 150, 40, 0.10)'
  const fg = dark ? '#e8c880' : '#8a6410'
  const shapes: Partial<Shape>[] = []
  const annotations: Partial<Annotations>[] = []
  for (const n of notes) {
    const s = parseMonth(n.start)
    const e = parseMonth(n.end)
    let x0 = new Date(s.getFullYear(), s.getMonth() - 1, 16).getTime()
    let x1 = new Date(e.getFullYear(), e.getMonth(), 16).getTime()
    if (xRange) {
      x0 = Math.max(x0, xRange[0])
      x1 = Math.min(x1, xRange[1])
      if (x0 >= x1) continue
    }
    shapes.push({
      type: 'rect',
      xref: 'x',
      yref: 'paper',
      x0,
      x1,
      y0: 0,
      y1: 1,
      fillcolor: fill,
      line: { width: 0 },
      layer: 'below',
    })
    annotations.push({
      xref: 'x',
      yref: 'paper',
      x: (x0 + x1) / 2,
      y: 1,
      yanchor: 'top',
      text: `${noteNum(n)}`,
      font: { size: 11, color: fg },
      bordercolor: fg,
      borderwidth: 1,
      borderpad: 2,
      showarrow: false,
      hovertext: `${n.title} (${fmtRange(n)})`,
      captureevents: true,
    })
  }
  return { shapes, annotations }
}

/** Append `notes`' shapes/markers to a plot layout. */
export function withNotes(layout: Partial<Layout>, notes: PlotNote[]): Partial<Layout> {
  if (!notes.length) return layout
  const range = layout.xaxis?.range as (Date | string | number)[] | undefined
  const xRange: [number, number] | undefined = range && [new Date(range[0]).getTime(), new Date(range[1]).getTime()]
  const { shapes, annotations } = noteLayers(notes, xRange)
  return {
    ...layout,
    shapes: [...shapes, ...(layout.shapes ?? [])],
    annotations: [...annotations, ...(layout.annotations ?? [])],
  }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function fmtMonth(m: string): string {
  const [y, mo] = m.split('-')
  return `${MONTHS[parseInt(mo) - 1]} '${y.slice(2)}`
}

export function fmtRange(n: PlotNote): string {
  return `${fmtMonth(n.start)}–${fmtMonth(n.end)}`
}

/** Collapsible numbered list matching the plot markers from `noteLayers`.
 *  Always one summary line while notes are shown (`show`), whatever `notes`
 *  holds: selection changes (e.g. pinning a legend item) then never shift
 *  the plots below. */
export function PlotNotes({ notes, show }: { notes: PlotNote[], show: boolean }) {
  if (!show) return null
  return (
    <details className="plot-notes">
      <summary>
        {notes.length
          ? `Notes on service disruptions (${notes.map(noteNum).join(', ')})`
          : 'No service-disruption notes for this view'}
      </summary>
      <ol>
        {notes.map(n => (
          <li key={n.id} value={noteNum(n)}>
            <strong>{n.title}</strong> <span className="plot-note-range">({fmtRange(n)})</span>: {n.body}
            {n.refs.map(r => <span key={r.url}> <a href={r.url} target="_blank" rel="noopener">{r.label}</a></span>)}
          </li>
        ))}
      </ol>
    </details>
  )
}
