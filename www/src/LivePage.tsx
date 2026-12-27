/**
 * `/live`: every PATH train, placed from the Port Authority's arrival predictions (`live/trains.ts`). Polls `/api/live`;
 * the first poll also brings the last minutes of `path-live`'s archive, so trains that have left every listing station
 * (into a terminal) show up too.
 */
import 'leaflet/dist/leaflet.css'
import { useQuery } from '@tanstack/react-query'
import L from 'leaflet'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  type Location, type Snapshot, type Train,
  EDGES, LINES, STATIONS, arrive, known, locate, predictions, trains,
} from './live/trains'
import { useDark } from './ThemeContext'
import { TILE_DARK, TILE_LIGHT, TILE_MAX_ZOOM, TILES_ATTR_HTML } from './tiles'
import './LivePage.scss'

const { cos, hypot, max, PI, round } = Math

interface LiveResponse { now: number, snapshot?: Snapshot, error?: string, history: Snapshot[] }

const POLL_MS = 15_000
/** Minutes of archive the first poll asks for */
const HISTORY_MIN = 15
/** Seconds of snapshots kept */
const KEEP = 20 * 60

const newest = (s: Snapshot) => max(-Infinity, ...predictions(s).map(p => p.updated))
const LINE_NAMES = new Map(LINES.map(l => [l.id, l.name]))
const name = (code: string) => STATIONS[code]?.name ?? code

function useSnapshots() {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const first = useRef(true)
  const q = useQuery({
    queryKey: ['live'],
    queryFn: async (): Promise<LiveResponse> => {
      const res = await fetch(`/api/live${first.current ? `?history=${HISTORY_MIN}` : ''}`, { cache: 'no-store' })
      if (!res.ok && res.status !== 502) throw new Error(`/api/live: HTTP ${res.status}`)
      first.current = false
      return res.json()
    },
    refetchInterval: POLL_MS,
  })
  useEffect(() => {
    const d = q.data
    if (!d) return
    setSnapshots(old => [...old, ...d.history, ...(d.snapshot ? [d.snapshot] : [])].filter(s => newest(s) >= d.now - KEEP))
  }, [q.data])
  return { snapshots, error: q.error?.message ?? q.data?.error }
}

function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now() / 1000)
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() / 1000), everyMs)
    return () => clearInterval(id)
  }, [everyMs])
  return now
}

interface Placed { train: Train, loc: Location }

const background = (colors: string[]) => colors.length === 1
  ? `#${colors[0]}`
  : `linear-gradient(90deg, ${colors.map((c, i) => `#${c} ${i * 100 / colors.length}% ${(i + 1) * 100 / colors.length}%`).join(', ')})`

const where = ({ station, from, to }: Location) => station ? `at ${name(station)}` : `${name(from!)} → ${name(to!)}`

const mins = (secs: number) => secs < 30 ? 'now' : `${round(secs / 60)} min`

/** A train's next listed stops; past the last one, its terminal by the schedule */
function nextStops(train: Train, now: number, n = 3): string {
  const next = train.stops.filter(s => s.at > now).slice(0, n)
  return next.length
    ? next.map(s => `${name(s.station)} ${mins(s.at - now)}`).join(' · ')
    : `${name(train.target)} ~${mins(max(0, arrive(train) - now))}`
}

const KX = cos(40.73 * PI / 180)

/** The adjacent stations a train is moving between, in its direction of travel */
function heading(train: Train, loc: Location): [string, string] {
  if (!loc.station) return [loc.from!, loc.to!]
  const i = train.pattern.indexOf(loc.station)
  return i + 1 < train.pattern.length ? [loc.station, train.pattern[i + 1]] : [train.pattern[i - 1], loc.station]
}

/**
 * Pixels to shift each train off the track's centerline, to the right of its direction of travel (PATH runs on the
 * right), so trains passing each other don't overlap; trains stopped at a station together, the same way, fan out.
 */
function offsets(placed: Placed[]): [number, number][] {
  const stopped = new Map<string, number>()
  return placed.map(({ train, loc }) => {
    const [a, b] = heading(train, loc).map(c => STATIONS[c])
    const [x, y] = [(b.lon - a.lon) * KX, a.lat - b.lat]
    const len = hypot(x, y) || 1
    const k = loc.station ? `${loc.station} ${heading(train, loc)}` : undefined
    const n = k ? stopped.get(k) ?? 0 : 0
    if (k) stopped.set(k, n + 1)
    const r = 7 + 13 * n
    return [-y / len * r, x / len * r]
  })
}

const translate = ([dx, dy]: [number, number]) => `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`

/** Match this frame's trains to last frame's markers, nearest first within a line and terminal, so each marker glides */
function assign(prev: { key: number, group: string, lon: number, lat: number }[], next: Placed[], fresh: () => number): number[] {
  const group = ({ train }: Placed) => `${train.line}>${train.target}`
  const pairs: [number, number, number][] = []
  next.forEach((p, j) => prev.forEach((q, i) => {
    if (q.group !== group(p)) return
    const d = hypot((p.loc.lon - q.lon) * KX, p.loc.lat - q.lat)
    if (d < .01) pairs.push([d, i, j])
  }))
  pairs.sort((a, b) => a[0] - b[0])
  const keys: (number | undefined)[] = next.map(() => undefined)
  const used = new Set<number>()
  for (const [, i, j] of pairs) {
    if (used.has(i) || keys[j] !== undefined) continue
    used.add(i)
    keys[j] = prev[i].key
  }
  return keys.map(k => k ?? fresh())
}

function LiveMap({ placed, now }: { placed: Placed[], now: number }) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const tiles = useRef<L.TileLayer | null>(null)
  const markers = useRef(new Map<number, { marker: L.Marker, group: string, lon: number, lat: number }>())
  const nextKey = useRef(0)
  const dark = useDark()

  useEffect(() => {
    const m = L.map(container.current!, { zoomSnap: .25, scrollWheelZoom: false, attributionControl: false })
    L.control.attribution({ prefix: false }).addAttribution(TILES_ATTR_HTML).addTo(m)
    // Wheel zoom once the map's been clicked, so it doesn't catch the page's scroll
    m.on('click', () => m.scrollWheelZoom.enable())
    m.on('mouseout', () => m.scrollWheelZoom.disable())
    for (const { track } of EDGES) {
      L.polyline(track.map(([lon, lat]) => [lat, lon]), { className: 'live-track', interactive: false }).addTo(m)
    }
    for (const s of Object.values(STATIONS)) {
      L.circleMarker([s.lat, s.lon], { radius: 4, className: 'live-station' })
        .bindTooltip(s.name, { direction: 'top', offset: [0, -4] })
        .addTo(m)
    }
    m.fitBounds(L.latLngBounds(Object.values(STATIONS).map(s => [s.lat, s.lon])), { padding: [36, 36] })
    map.current = m
    return () => {
      m.remove()
      map.current = null
      tiles.current = null
      markers.current.clear()
    }
  }, [])

  useEffect(() => {
    const m = map.current!
    tiles.current?.remove()
    tiles.current = L.tileLayer(dark ? TILE_DARK : TILE_LIGHT, { maxZoom: TILE_MAX_ZOOM }).addTo(m)
    tiles.current.bringToBack()
  }, [dark])

  useEffect(() => {
    const m = map.current
    if (!m) return
    const prev = [...markers.current.entries()].map(([key, { group, lon, lat }]) => ({ key, group, lon, lat }))
    const keys = assign(prev, placed, () => nextKey.current++)
    const seen = new Set(keys)
    for (const [key, { marker }] of markers.current) {
      if (seen.has(key)) continue
      marker.remove()
      markers.current.delete(key)
    }
    const shifts = offsets(placed)
    placed.forEach(({ train, loc }, i) => {
      const key = keys[i]
      const transform = translate(shifts[i])
      const tip = `<b>${LINE_NAMES.get(train.line)}</b><br>to ${train.headsign}, ${where(loc)}<br>${nextStops(train, now)}`
      const group = `${train.line}>${train.target}`
      const had = markers.current.get(key)
      if (had) {
        had.marker.setLatLng([loc.lat, loc.lon]).setTooltipContent(tip)
        const dot = had.marker.getElement()?.firstElementChild as HTMLElement | null
        if (dot) dot.style.transform = transform
        markers.current.set(key, { ...had, lon: loc.lon, lat: loc.lat })
        return
      }
      const icon = L.divIcon({ className: 'live-train', html: `<span style="background: ${background(train.colors)}; transform: ${transform}"></span>`, iconSize: [14, 14] })
      const marker = L.marker([loc.lat, loc.lon], { icon, keyboard: false })
        .bindTooltip(tip, { direction: 'top', offset: [0, -8] })
        .addTo(m)
      markers.current.set(key, { marker, group, lon: loc.lon, lat: loc.lat })
    })
  }, [placed, now])

  return <div ref={container} className="live-map" />
}

export default function LivePage() {
  const { snapshots, error } = useSnapshots()
  const now = useNow(1000)
  const at = useMemo(() => known(snapshots), [snapshots])
  const placed = useMemo(() => trains(at(now), now).map(train => ({ train, loc: locate(train, now) })), [at, now])
  const asOf = useMemo(() => max(-Infinity, ...snapshots.map(newest)), [snapshots])
  const order = (id: string) => LINES.findIndex(l => l.id === id)
  const rows = [...placed].sort((a, b) => order(a.train.line) - order(b.train.line) || a.train.target.localeCompare(b.train.target))
  return (
    <div className="live-page">
      <h1>PATH trains, live</h1>
      <p className="live-status">
        {snapshots.length
          ? <>{placed.length} trains · predictions as of {new Date(asOf * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</>
          : 'Loading…'}
        {error && <span className="live-error"> · {error}</span>}
      </p>
      <LiveMap placed={placed} now={now} />
      <p className="live-note">
        The Port Authority publishes only when the next trains reach each station, not where they are. Positions here
        are worked out from those times and the timetable, so a train can be a little off, especially between
        Journal Square and Harrison, and at terminals.
      </p>
      <table className="live-trains">
        <thead><tr><th>Line</th><th>To</th><th>Where</th><th>Next</th></tr></thead>
        <tbody>
          {rows.map(({ train, loc }, i) => (
            <tr key={i}>
              <td><span className="live-swatch" style={{ background: background(train.colors) }} /><span className="live-line-name">{LINE_NAMES.get(train.line)}</span></td>
              <td>{train.headsign}</td>
              <td>{where(loc)}</td>
              <td>{nextStops(train, now, 2) || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

