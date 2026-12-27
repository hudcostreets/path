import { describe, expect, it } from "vitest"
import MINUTE from "./fixtures/2026-12-27T17-12.json"
import {
  type Location, type Snapshot, type Train,
  LINES, arrivals, freshest, known, locate, pattern, predictions, runSecs, trains,
} from "./trains"

const line = (id: string) => LINES.find(l => l.id === id)!

/** `HH:MM:SS`, Eastern */
const hms = (t: number) => new Date(t * 1000).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour12: false })
const sec = (hms: string) => Date.parse(`2026-12-27T${hms}-05:00`) / 1000

const where = ({ station, from, to, frac }: Location) =>
  station ? `at ${station}` : `${from}→${to} ${Math.round(frac * 100)}%`

/** One line per train: line, terminal, where it is at `t`, and its listed stops */
const summary = (ts: Train[], t: number) => ts.map(tr =>
  `${tr.line} →${tr.target}: ${where(locate(tr, t))}${tr.after ? ` (after ${tr.after})` : ""}; ${tr.stops.map(s => `${s.station} ${hms(s.at)}`).join(", ")}`)

const message = (target: string, secs: number, lineColor: string, lastUpdated: string) => ({
  target, secondsToArrival: `${secs}`, arrivalTimeMessage: `${Math.round(secs / 60)} min`, lineColor, headSign: target, lastUpdated,
})

describe("predictions", () => {
  it("an arrival time from each message: `lastUpdated` + `secondsToArrival`", () => {
    const snapshot: Snapshot = { results: [{
      consideredStation: "HOB",
      destinations: [{ label: "ToNJ", messages: [message("JSQ", 33, "4D92FB,FF9900", "2026-12-27T10:58:56.1-05:00")] }],
    }] }
    expect(predictions(snapshot)).toEqual([{
      station: "HOB", dir: "ToNJ", target: "JSQ", colors: ["4D92FB", "FF9900"], headsign: "JSQ",
      at: sec("10:58:56.1") + 33, updated: sec("10:58:56.1"),
    }])
  })
})

describe("freshest", () => {
  it("keeps each station and direction's newest list, even when an older one comes later", () => {
    const snap = (station: string, secs: number, lastUpdated: string): Snapshot => ({ results: [{
      consideredStation: station,
      destinations: [{ label: "ToNY", messages: [message("WTC", secs, "D93A30", lastUpdated)] }],
    }] })
    const ps = freshest([
      snap("GRV", 60, "2026-12-27T11:00:20-05:00"),
      snap("EXP", 200, "2026-12-27T11:00:20-05:00"),
      snap("GRV", 100, "2026-12-27T11:00:00-05:00"),
      snap("EXP", 170, "2026-12-27T11:00:50-05:00"),
    ])
    expect(ps.map(p => `${p.station} ${hms(p.at)}`)).toEqual(["GRV 11:01:20", "EXP 11:03:40"])
  })
})

describe("arrivals and known", () => {
  const snap = (station: string, lineColor: string, target: string, lastUpdated: string, ...secs: number[]): Snapshot => ({ results: [{
    consideredStation: station,
    destinations: [{ label: target === "33S" ? "ToNY" : "ToNJ", messages: secs.map(s => message(target, s, lineColor, lastUpdated)) }],
  }] })
  const grv = (lastUpdated: string, ...secs: number[]) => snap("GRV", "D93A30", "NWK", `2026-12-27T${lastUpdated}-05:00`, ...secs)
  const show = (ps: { station: string, at: number }[]) => ps.map(p => `${p.station} ${hms(p.at)}`)
  const snaps = [
    grv("11:00:00", 60, 360),
    // The same two trains
    grv("11:00:16", 44, 344),
    // The 11:01 train is gone, and the list was made after it was due
    grv("11:01:30", 270, 570),
  ]

  it("a train first in one list and gone from the next, made after it was due, has arrived", () => {
    expect(show(arrivals(snaps))).toEqual(["GRV 11:01:00"])
  })

  it("a list may drop a train shortly before its time; one dropped earlier than `EARLY` hasn't arrived", () => {
    expect([
      // Due 11:01:00; dropped by a list made at 11:00:19, 41 s before
      arrivals([grv("11:00:00", 60, 360), grv("11:00:19", 341)]),
      // Due 11:03:00; dropped 164 s before
      arrivals([grv("11:00:00", 180, 480), grv("11:00:16", 464)]),
    ].map(show)).toEqual([["GRV 11:01:00"], []])
  })

  it("`known`: each station's newest list, and what arrived in the last `HISTORY` seconds, up to `t`", () => {
    const at = known(snaps)
    expect([sec("11:00:50"), sec("11:01:40"), sec("11:16:01")].map(t => show(at(t)))).toEqual([
      ["GRV 11:06:00", "GRV 11:11:00"],
      ["GRV 11:06:00", "GRV 11:11:00", "GRV 11:01:00"],
      ["GRV 11:06:00", "GRV 11:11:00"],
    ])
  })

  it("places a train that has left every station listing it, on its way into the terminal", () => {
    // 33rd Street lists only departures, so once a train leaves 23rd Street, only its arrival there says it's coming
    const at = known([
      snap("23S", "FF9900", "33S", "2026-12-27T11:00:00-05:00", 60),
      snap("23S", "FF9900", "33S", "2026-12-27T11:01:30-05:00", 390),
    ])
    const t = sec("11:02:00")
    expect(summary(trains(at(t), t), t)).toEqual([
      "JSQ-33S →33S: 23S→33S 33%; 23S 11:01:00",
      "JSQ-33S →33S: NEW→CHR 75%; 23S 11:08:00",
    ])
  })
})

describe("network", () => {
  it("patterns run toward the terminal; a train turning short goes by its direction", () => {
    expect([
      pattern(line("NWK-WTC"), "WTC", "ToNY"),
      pattern(line("NWK-WTC"), "NWK", "ToNJ"),
      pattern(line("NWK-WTC"), "GRV", "ToNJ"),
      pattern(line("WTC-33S"), "WTC", "ToNJ"),
      pattern(line("HOB-33S"), "JSQ", "ToNJ"),
    ]).toEqual([
      ["NWK", "HAR", "JSQ", "GRV", "EXP", "WTC"],
      ["WTC", "EXP", "GRV", "JSQ", "HAR", "NWK"],
      ["WTC", "EXP", "GRV"],
      ["33S", "23S", "14S", "09S", "CHR", "NEW", "EXP", "WTC"],
      null,
    ])
  })

  it("running times are each line's own: Newport to Hoboken is slower via Hoboken to 33rd Street", () => {
    expect([
      runSecs(line("HOB-WTC"), "NEW", "HOB"),
      runSecs(line("JSQ-HOB-33S"), "NEW", "HOB"),
      runSecs(line("JSQ-33S"), "GRV", "JSQ"),
      runSecs(line("JSQ-33S"), "JSQ", "GRV"),
    ]).toEqual([240, 480, 300, 240])
  })
})

describe("trains", () => {
  const t = sec("11:00:00")
  const station = (consideredStation: string, label: string, messages: ReturnType<typeof message>[]) =>
    ({ consideredStation, destinations: [{ label, messages }] })
  const lu = "2026-12-27T11:00:00-05:00"

  it("links a train's predictions at successive stations, and places it", () => {
    // Two Newark-bound trains: one between Grove Street and Journal Square, one at Exchange Place
    const snapshot: Snapshot = { results: [
      station("EXP", "ToNJ", [message("NWK", 0, "D93A30", lu)]),
      station("GRV", "ToNJ", [message("NWK", 180, "D93A30", lu)]),
      station("JSQ", "ToNJ", [message("NWK", 120, "D93A30", lu), message("NWK", 480, "D93A30", lu)]),
      station("HAR", "ToNJ", [message("NWK", 780, "D93A30", lu), message("NWK", 1140, "D93A30", lu)]),
    ] }
    expect(summary(trains(predictions(snapshot), t), t)).toEqual([
      "NWK-WTC →NWK: at EXP; EXP 11:00:00, GRV 11:03:00, JSQ 11:08:00, HAR 11:19:00",
      "NWK-WTC →NWK: GRV→JSQ 50% (after GRV); JSQ 11:02:00, HAR 11:13:00",
    ])
  })

  it("carries a train past stations whose lists are full, and drops stale predictions", () => {
    // Exchange Place lists only its next two trains toward New Jersey (one on each line), so the second Newark train
    // leaving World Trade Center isn't listed there, but is again at Journal Square
    const snapshot: Snapshot = { results: [
      station("WTC", "ToNJ", [message("NWK", 60, "D93A30", lu), message("NWK", 360, "D93A30", lu)]),
      { consideredStation: "EXP", destinations: [
        { label: "ToNJ", messages: [message("NWK", 300, "D93A30", lu), message("HOB", 330, "65C100", lu)] },
        { label: "ToNY", messages: [message("WTC", 120, "D93A30", lu)] },
      ] },
      station("JSQ", "ToNJ", [message("NWK", 720, "D93A30", lu), message("NWK", 1020, "D93A30", lu), message("NWK", -3000, "D93A30", lu)]),
    ] }
    expect(summary(trains(predictions(snapshot), t), t)).toEqual([
      "NWK-WTC →NWK: at WTC; WTC 11:01:00, EXP 11:05:00, JSQ 11:12:00",
      "NWK-WTC →NWK: at WTC; WTC 11:06:00, JSQ 11:17:00",
      "HOB-WTC →HOB: at WTC (after WTC); EXP 11:05:30",
      "NWK-WTC →WTC: GRV→EXP 33%; EXP 11:02:00",
    ])
  })

  it("keeps a train waiting at a terminal only if it leaves before the line's next train in", () => {
    // Hoboken lists departures at 11:05 and 11:25; the next train in reaches Christopher Street at 11:04, Hoboken at 11:14
    const snapshot: Snapshot = { results: [
      station("HOB", "ToNY", [message("33S", 300, "4D92FB", lu), message("33S", 1500, "4D92FB", lu)]),
      station("CHR", "ToNJ", [message("HOB", 240, "4D92FB", lu)]),
    ] }
    expect(summary(trains(predictions(snapshot), t), t)).toEqual([
      "HOB-33S →33S: at HOB; HOB 11:05:00",
      // Nothing lists it before Christopher Street, so it's placed back from there by the schedule
      "HOB-33S →HOB: at 23S; CHR 11:04:00",
    ])
  })

  it("a real minute: every train on the system at 12:13:42 on Sunday, 27 Dec 2026", () => {
    const t = MINUTE.polls[MINUTE.polls.length - 1].at
    expect(hms(t)).toBe("12:13:42")
    expect(summary(trains(freshest(MINUTE.snapshots as Snapshot[]), t), t)).toEqual([
      "NWK-WTC →WTC: at NWK; NWK 12:30:00, HAR 12:31:41, JSQ 12:42:42",
      "NWK-WTC →WTC: HAR→JSQ 28% (after HAR); JSQ 12:21:37, EXP 12:29:07",
      "NWK-WTC →NWK: at WTC; WTC 12:27:00, EXP 12:30:41, JSQ 12:38:11, HAR 12:49:11",
      "NWK-WTC →NWK: EXP→GRV 76% (after EXP); GRV 12:14:26, JSQ 12:18:55, HAR 12:29:55",
      "JSQ-33S →33S: at JSQ; JSQ 12:20:00, GRV 12:24:11",
      "JSQ-33S →33S: JSQ→GRV 88% (after JSQ); GRV 12:14:11, NEW 12:17:41",
      "JSQ-33S →33S: NEW→CHR 76% (after NEW); CHR 12:15:37, 09S 12:17:07, 14S 12:18:32, 23S 12:20:07",
      "JSQ-33S →JSQ: at 33S; 33S 12:20:00",
      "JSQ-33S →JSQ: 23S→14S 68% (after 33S); 23S 12:12:58, 14S 12:14:02, 09S 12:15:31, CHR 12:17:14, NEW 12:25:01",
      "JSQ-33S →JSQ: CHR→NEW 73% (after CHR); NEW 12:15:52, GRV 12:19:23",
      "HOB-WTC →HOB: at WTC; WTC 12:28:00",
      "HOB-WTC →HOB: EXP→NEW 27% (after WTC); EXP 12:12:52, NEW 12:15:52",
      "HOB-33S →33S: at HOB; HOB 12:14:59",
      "HOB-33S →33S: at HOB; HOB 12:24:59",
      "HOB-33S →33S: HOB→CHR 96% (after HOB); CHR 12:14:02, 09S 12:15:32, 14S 12:17:02, 23S 12:18:32",
      "HOB-33S →HOB: at 33S; 33S 12:15:00, 23S 12:16:01, 14S 12:17:32, 09S 12:19:01, CHR 12:20:31",
    ])
  })
})
