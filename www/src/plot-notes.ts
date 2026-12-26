/** Hand-curated notes on service disruptions (`annotations.tsx` draws them on the time-series plots), and the
 *  baseline cells they exclude. DOM-free: the Worker's recovery cards compute the page's baselines from them. */
import type { RangeNote } from "pltly/core"
import type { Param } from "use-prms/core"
import { noteExclusions } from "./baselines"
import { DAY_TYPES, WEEKEND, type DayType } from "./dayTypes"
import { HOB_33, STATIONS } from "./stations"

/** A service disruption: a pltly range note (its band and numbered marker on the plots, its text below them), with
 *  what it affected. */
export type DisruptionNote = RangeNote & {
  /** Stable 1-char code, for `?x=` (which notes' months to exclude from "Recovery" baselines) */
  code: string
  /** First and last affected months, `YYYY-MM` (inclusive) */
  x0: string
  x1: string
  body: string
  /** The day types the disruption affected. */
  dayTypes: DayType[]
  stations: readonly string[]
  refs: { label: string, url: string }[]
}

const UPTOWN = HOB_33.filter(s => s !== "Hoboken")

export const PLOT_NOTES: DisruptionNote[] = [
  {
    id: "sandy",
    code: "s",
    x0: "2012-11",
    x1: "2013-02",
    severity: "caveat",
    title: "Hurricane Sandy",
    body: "Sandy flooded PATH's Hudson River tunnels and several stations (Oct 29, 2012). Service was restored in stages; Hoboken, Exchange Place, and WTC were the slowest to return, and WTC and Exchange Place were also closed on some weekends into early 2013.",
    dayTypes: [...DAY_TYPES],
    stations: STATIONS,
    refs: [],
  },
  {
    id: "wtc-exp-2014",
    code: "e",
    x0: "2014-02",
    x1: "2014-12",
    severity: "caveat",
    title: "WTC, Exchange Place closed most weekends",
    body: "WTC and Exchange Place were closed on most weekends in 2014, for Sandy repairs and Positive Train Control installation. Weekend service resumed Dec 20, 2014.",
    dayTypes: [...WEEKEND],
    stations: ["WTC", "Exchange Place"],
    refs: [{ label: "CBS", url: "https://www.cbsnews.com/newyork/news/weekend-path-service-resumes-at-exchange-place-world-trade-center" }],
  },
  {
    id: "uptown-2016",
    code: "u",
    x0: "2016-08",
    x1: "2016-12",
    severity: "caveat",
    title: "33rd St line closed weekends",
    body: "Weekend service on the 33rd St line was suspended (Aug–Dec 2016) for signal upgrades. PATH ran Hoboken–WTC trains plus shuttle buses from WTC, so WTC weekend ridership roughly doubled (Exchange Place's rose ~40%), while Hoboken's and Newport's fell. Full weekend service resumed Dec 24.",
    dayTypes: [...WEEKEND],
    stations: [...UPTOWN, "Hoboken", "Newport", "Exchange Place", "WTC"],
    refs: [{ label: "CBS", url: "https://www.cbsnews.com/newyork/news/weekend-path-service-suspended" }],
  },
  {
    id: "uptown-2018",
    code: "p",
    x0: "2018-07",
    x1: "2018-10",
    severity: "caveat",
    title: "33rd St line closed weekends (PTC)",
    body: "Weekend service on the 33rd St line was mostly suspended (Jul–Oct 2018) for Positive Train Control work, and Hoboken–WTC trains didn't run on weekends. WTC and Exchange Place absorbed many of those riders.",
    dayTypes: [...WEEKEND],
    stations: [...UPTOWN, "Hoboken", "Newport", "Exchange Place", "WTC"],
    refs: [{ label: "Wikipedia", url: "https://en.wikipedia.org/wiki/Journal_Square%E2%80%9333rd_Street_(via_Hoboken)" }],
  },
  {
    id: "wtc-2019",
    code: "w",
    x0: "2019-01",
    x1: "2020-12",
    severity: "caveat",
    title: "WTC closed most weekends",
    body: "WTC was closed on weekends (except major holiday weekends) from Jan 5, 2019 through Dec 2020, for Sandy tunnel repairs; Newark–WTC trains ended at Exchange Place.",
    dayTypes: [...WEEKEND],
    stations: ["WTC", "Exchange Place"],
    refs: [{ label: "Mass Transit", url: "https://www.masstransitmag.com/rail/infrastructure/article/21039277/sandy-storm-repairs-remove-paths-wtc-station-from-service-during-weekends-in-2019-and-2020" }],
  },
]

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
