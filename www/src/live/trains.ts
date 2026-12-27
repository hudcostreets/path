/**
 * PATH trains, from `ridepath.json`'s arrival predictions (see `specs/live-trains.md`).
 *
 * The Port Authority publishes, for each station and direction, when the next few trains arrive, with no train IDs or
 * positions. `trains` links one train's predictions at successive stations; `locate` places it on the track.
 */
import NETWORK from './network.json'

/** `ridepath.json`, as published */
export interface Snapshot {
    results: {
        consideredStation: string
        destinations: { label: string, messages: Message[] }[]
    }[]
}

export interface Message {
    target: string
    secondsToArrival: string
    arrivalTimeMessage: string
    lineColor: string
    headSign: string
    /** e.g. `2026-12-27T10:56:16.567045-05:00` */
    lastUpdated: string
}

/** One train's arrival at one station. Times are epoch seconds. */
export interface Prediction {
    station: string
    /** `ToNY` or `ToNJ` */
    dir: string
    target: string
    /** `lineColor`, split: `['4D92FB', 'FF9900']` for Journal Square–33rd Street via Hoboken */
    colors: string[]
    headsign: string
    /** When it reaches `station`: `lastUpdated` + `secondsToArrival`, which stays put from one snapshot to the next */
    at: number
    /** `lastUpdated` */
    updated: number
}

export interface Station { name: string, lon: number, lat: number }
export interface Edge { from: string, to: string, track: number[][] }
export interface Line {
    id: string
    name: string
    colors: string[]
    /** From New Jersey toward Manhattan */
    stations: string[]
    /** Scheduled seconds between consecutive `stations`: `[toward, away]`, from GTFS */
    secs: number[][]
}

export const STATIONS: Record<string, Station> = NETWORK.stations
export const EDGES: Edge[] = NETWORK.edges
export const LINES: Line[] = NETWORK.lines
const LINE = new Map(LINES.map(l => [l.id, l]))

/** Predictions older than this are dropped: one stuck in the feed for 50 min was seen */
export const STALE = 300

function groupBy<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>()
  for (const x of xs) {
    const k = key(x)
    const g = m.get(k)
    if (g) g.push(x)
    else m.set(k, [x])
  }
  return m
}

export function predictions({ results }: Snapshot): Prediction[] {
  return results.flatMap(({ consideredStation: station, destinations }) =>
    destinations.flatMap(({ label: dir, messages }) => messages.map(m => {
      const updated = Date.parse(m.lastUpdated) / 1000
      return {
        station, dir, target: m.target, colors: m.lineColor.split(','), headsign: m.headSign,
        at: updated + Number(m.secondsToArrival), updated,
      }
    })))
}

/** Each station and direction's newest list, across snapshots: a poll can return older content than the one before it */
export function freshest(snapshots: Snapshot[]): Prediction[] {
  const lists = new Map<string, Prediction[]>()
  for (const snapshot of snapshots) {
    for (const [sd, ps] of groupBy(predictions(snapshot), p => `${p.station} ${p.dir}`)) {
      const old = lists.get(sd)
      if (!old || ps[0].updated > old[0].updated) lists.set(sd, ps)
    }
  }
  return [...lists.values()].flat()
}

/**
 * Seconds before its predicted time that a list may drop a train that has arrived. Lists drop their first train from
 * ~75 s after its time (it's leaving; ~30 s is typical) to ~75 s before; trains still listed move by under 30 s
 * (2026-12-27's archive).
 */
const EARLY = 90

/**
 * Trains that reached a station: ones at the front of a station's list that the next list (by `lastUpdated`) no longer
 * has, though it was made no more than `EARLY` seconds before they were due. `at` is their last prediction.
 */
export function arrivals(snapshots: Snapshot[]): Prediction[] {
  const lists = new Map<string, Map<number, Prediction[]>>()
  for (const snapshot of snapshots) {
    for (const [sd, ps] of groupBy(predictions(snapshot), p => `${p.station} ${p.dir}`)) {
      const byUpdated = lists.get(sd) ?? new Map<number, Prediction[]>()
      byUpdated.set(ps[0].updated, ps)
      lists.set(sd, byUpdated)
    }
  }
  const out: Prediction[] = []
  for (const byUpdated of lists.values()) {
    const ordered = [...byUpdated.entries()].sort(([a], [b]) => a - b).map(([, ps]) => ps)
    ordered.slice(1).forEach((next, i) => {
      for (const ps of groupBy(ordered[i], service).values()) {
        const later = next.filter(n => service(n) === service(ps[0]))
        for (const p of [...ps].sort((a, b) => a.at - b.at)) {
          if (p.at > next[0].updated + EARLY || later.some(n => Math.abs(n.at - p.at) <= 120)) break
          out.push(p)
        }
      }
    })
  }
  return out.sort((a, b) => a.at - b.at)
}

/** Seconds of past arrivals `known` keeps: enough for the longest run into a terminal */
export const HISTORY = 900

/**
 * What's known from `snapshots` at time `t` (none after `t`): each station's newest list, and the trains that reached a
 * station in the last `HISTORY` seconds. The snapshots are read once; the result is a function of `t`.
 */
export function known(snapshots: Snapshot[]): (t: number) => Prediction[] {
  const lists = freshest(snapshots)
  const arrived = arrivals(snapshots)
  return t => [...lists, ...arrived.filter(p => p.at <= t && p.at >= t - HISTORY)]
}

/** The track from `a` to the adjacent `b`: [lon, lat] points */
function track(a: string, b: string): number[][] {
  for (const e of EDGES) {
    if (e.from === a && e.to === b) return e.track
    if (e.from === b && e.to === a) return [...e.track].reverse()
  }
  throw new Error(`No track between ${a} and ${b}`)
}

/** `line`'s scheduled running time from `a` to the next station `b`, seconds */
export function runSecs(line: Line, a: string, b: string): number {
  const { stations, secs } = line
  const i = stations.indexOf(a)
  if (stations[i + 1] === b) return secs[0][i]
  if (stations[i - 1] === b) return secs[1][i - 1]
  throw new Error(`${line.id}: ${a} and ${b} aren't adjacent`)
}

/** The point `frac` of the way along the track from `a` to the adjacent `b`: [lon, lat] */
export function along(a: string, b: string, frac: number): [number, number] {
  const pts = track(a, b)
  const kx = Math.cos(40.73 * Math.PI / 180)
  const lens = pts.slice(1).map((p, i) => Math.hypot((p[0] - pts[i][0]) * kx, p[1] - pts[i][1]))
  let rest = Math.min(1, Math.max(0, frac)) * lens.reduce((s, l) => s + l, 0)
  let i = 0
  while (i < lens.length - 1 && rest > lens[i]) rest -= lens[i++]
  const f = lens[i] ? Math.min(1, rest / lens[i]) : 0
  return [pts[i][0] + f * (pts[i + 1][0] - pts[i][0]), pts[i][1] + f * (pts[i + 1][1] - pts[i][1])]
}

/** `line`'s stations in the order a train bound for `target` stops at them, ending there */
export function pattern(line: Line, target: string, dir: string): string[] | null {
  const { stations } = line
  const j = stations.indexOf(target)
  if (j < 0) return null
  const toward = stations.slice(0, j + 1)
  const away = stations.slice(j).reverse()
  if (j === stations.length - 1) return toward
  if (j === 0) return away
  // A train turning short of the end: lines are listed from New Jersey toward Manhattan
  return dir === 'ToNY' ? toward : away
}

/** A line and terminal, as predictions name them */
const service = (p: Prediction) => `${[...p.colors].sort()}>${p.target}`

const sameColors = (a: string[], b: string[]) => a.length === b.length && a.every(c => b.includes(c))

export interface Stop { station: string, at: number }

export interface Train {
    /** `Line.id` */
    line: string
    colors: string[]
    target: string
    /** `ToNY` or `ToNJ`, as stations list it */
    dir: string
    headsign: string
    /** The line's stations in travel order, ending at `target` */
    pattern: string[]
    /** Listed stops, in order. A station whose list was full before this train is skipped */
    stops: Stop[]
    /** The station before its first stop, when that station lists trains due after this one: this one has left it */
    after?: string
}

interface Open { train: Train, proj: number, span: number }

/**
 * Link predictions into trains. On one line toward one terminal, trains keep their order, so walking the line's
 * stations in order, each station's predictions are the trains that have left the previous station, then the trains
 * still before it. A station lists only its next few trains, so one beyond that horizon is carried on to the next.
 *
 * Given `t` (epoch seconds), it drops predictions more than `STALE` seconds old, and trains seen only at stations
 * they've passed, unless they're running where no station lists them.
 */
export function trains(preds: Prediction[], t?: number): Train[] {
  const live = t === undefined ? preds : preds.filter(p => p.at >= t - STALE)
  const horizons = new Map<string, number>()
  for (const { station, dir, at } of live) {
    const k = `${station} ${dir}`
    horizons.set(k, Math.max(horizons.get(k) ?? -Infinity, at))
  }
  const horizon = (station: string, dir: string) => horizons.get(`${station} ${dir}`) ?? -Infinity
  const out: Train[] = []
  for (const ps of groupBy(live, service).values()) {
    const { colors, target, headsign, dir } = ps[0]
    const byStation = groupBy(ps, p => p.station)
    // The line that serves the most of these stations; the shorter on a tie
    const fits = LINES.filter(l => sameColors(l.colors, colors)).flatMap(line => {
      const pat = pattern(line, target, dir)
      return pat ? [{ line, pat, n: [...byStation.keys()].filter(s => pat.includes(s)).length }] : []
    }).sort((a, b) => b.n - a.n || a.pat.length - b.pat.length)
    if (!fits.length) continue
    const { line, pat } = fits[0]
    let open: Open[] = []
    pat.forEach((station, i) => {
      const secs = i ? runSecs(line, pat[i - 1], station) : 0
      for (const o of open) {
        o.proj += secs
        o.span += secs
      }
      const next: Open[] = []
      let k = 0
      for (const at of (byStation.get(station) ?? []).map(p => p.at).sort((a, b) => a - b)) {
        let o: Open | undefined
        while (k < open.length) {
          const c = open[k]
          const gap = at - c.proj
          // Too early for `c`: a train that has left the previous station
          if (gap < -(c.span * .5 + 30)) break
          k++
          if (gap <= c.span * .5 + 180) {
            o = c
            break
          }
          // `c` was due here before `at`, but isn't listed: it's not coming
        }
        if (o) {
          o.train.stops.push({ station, at })
          o.proj = at
          o.span = 0
        } else {
          const train: Train = { line: line.id, colors, target, dir, headsign, pattern: pat, stops: [{ station, at }] }
          if (i && horizon(pat[i - 1], dir) >= at - secs) train.after = pat[i - 1]
          out.push(train)
          o = { train, proj: at, span: 0 }
        }
        next.push(o)
      }
      // Trains due after the last one this station lists may still come: carry them on
      for (; k < open.length; k++) if (open[k].proj > horizon(station, dir)) next.push(open[k])
      open = next
    })
  }
  // A train seen only at stations it has passed is still running only where no list could show it (into a terminal)
  const running = t === undefined ? out : out.filter(tr => {
    const last = tr.stops[tr.stops.length - 1]
    if (last.at > t) return true
    const i = tr.pattern.indexOf(last.station)
    const next = tr.pattern[i + 1]
    if (!next) return false
    const line = LINE.get(tr.line)!
    const due = last.at + runSecs(line, last.station, next)
    return due > horizon(next, tr.dir) && t < arrive(tr) + 60
  })
  return dropTurns(running)
}

/**
 * A terminal lists departures well ahead, including trains still on their way in. Keep a train waiting at its first
 * station only if it leaves before the line's next train due in there arrives (or, with none due, the first to leave).
 */
function dropTurns(ts: Train[]): Train[] {
  // A train turns into one of the same line
  const inbound = new Map<string, number>()
  for (const t of ts) {
    const k = `${t.line}@${t.target}`
    inbound.set(k, Math.min(inbound.get(k) ?? Infinity, arrive(t)))
  }
  const firsts = new Map<string, number>()
  for (const t of ts) {
    if (t.stops[0].station !== t.pattern[0]) continue
    const k = `${t.line}@${t.pattern[0]}>${t.target}`
    firsts.set(k, Math.min(firsts.get(k) ?? Infinity, t.stops[0].at))
  }
  return ts.filter(t => {
    const [{ station, at }] = t.stops
    if (station !== t.pattern[0]) return true
    const due = inbound.get(`${t.line}@${station}`)
    return due === undefined ? at === firsts.get(`${t.line}@${station}>${t.target}`) : at <= due + 60
  })
}

/** When `train` reaches its terminal, by the schedule from its last listed stop */
export function arrive(train: Train): number {
  const line = LINE.get(train.line)!
  const { pattern: pat } = train
  const last = train.stops[train.stops.length - 1]
  let at = last.at
  for (let i = pat.indexOf(last.station); i < pat.length - 1; i++) at += runSecs(line, pat[i], pat[i + 1])
  return at
}

export interface Location {
    /** Stopped at, or waiting at a terminal */
    station?: string
    /** Between stations */
    from?: string
    to?: string
    frac: number
    lon: number
    lat: number
}

function stopped(station: string): Location {
  const { lon, lat } = STATIONS[station]
  return { station, frac: 0, lon, lat }
}

function between(from: string, to: string, frac: number): Location {
  const [lon, lat] = along(from, to, frac)
  return { from, to, frac, lon, lat }
}

/** The point `secs` of scheduled running time past `pat[i]` (before it, if negative), stopping at the ends */
function place(line: Line, pat: string[], i: number, secs: number): Location {
  while (secs < 0 && i > 0) {
    const s = runSecs(line, pat[i - 1], pat[i])
    if (-secs < s) return between(pat[i - 1], pat[i], 1 + secs / s)
    secs += s
    i--
  }
  while (secs > 0 && i < pat.length - 1) {
    const s = runSecs(line, pat[i], pat[i + 1])
    if (secs < s) return between(pat[i], pat[i + 1], secs / s)
    secs -= s
    i++
  }
  return stopped(pat[i])
}

/**
 * Where `train` is at `t` (epoch seconds). Between two of its listed stops, it runs at their pace; before the first,
 * it's back from there by the schedule (no further than `after`); after the last, on by the schedule.
 */
export function locate(train: Train, t: number): Location {
  const line = LINE.get(train.line)!
  const { pattern: pat, stops, after } = train
  const n = stops.findIndex(s => s.at > t)
  if (n === 0) {
    const [{ station, at }] = stops
    const i = pat.indexOf(station)
    const back = at - t
    const max = after ? runSecs(line, after, station) : back
    return place(line, pat, i, -Math.min(back, max))
  }
  if (n < 0) {
    const { station, at } = stops[stops.length - 1]
    return place(line, pat, pat.indexOf(station), t - at)
  }
  const [a, b] = [stops[n - 1], stops[n]]
  const [ia, ib] = [pat.indexOf(a.station), pat.indexOf(b.station)]
  let total = 0
  for (let i = ia; i < ib; i++) total += runSecs(line, pat[i], pat[i + 1])
  return place(line, pat, ia, total * (t - a.at) / (b.at - a.at))
}
