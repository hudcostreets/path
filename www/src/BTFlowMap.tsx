import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useUrlState, llzParam, type LLZ } from 'use-prms'
import {
  ribbonArrow, offsetPath, pxToHalfDeg, pxToDeg, smoothPath,
  type LatLon,
} from 'geo-sankey'
import { useDark } from './plot-utils'
import { BT_CROSSING_PATHS, BT_BBOX, BT_CROSSING_LABELS } from './bt-crossings-geo'
import { TILE_DARK, TILE_LIGHT, TILE_MAX_ZOOM } from './tiles'
import { Tooltip, useNoNativeTitles } from './Tooltip'

type TrafficRow = { crossing: string, type: string, year: number, month: string, count: number }

// Stack order along the perpendicular axis (NJ→NY ribbons read top-to-bottom).
const VEHICLE_TYPES = ['Buses', 'Trucks', 'Automobiles'] as const

const VEHICLE_TYPE_COLORS: Record<string, string> = {
  Automobiles: '#636efa',
  Buses:       '#EF553B',
  Trucks:      '#00cc96',
}

// Per-crossing palette. Used by edit-mode drag handles AND by labels' pinned
// border (so the click-pinned crossing's chip wears its own brand color).
const CROSSING_PALETTE: Record<string, string> = {
  'George Washington Bridge': '#636efa',
  'Lincoln Tunnel': '#EF553B',
  'Holland Tunnel': '#00cc96',
  'Bayonne Bridge': '#19d3f3',
  'Goethals Bridge': '#ab63fa',
  'Outerbridge Crossing': '#FFA15A',
}

// Max ribbon width (Autos at the busiest crossing) in pixels at the rendered
// zoom — before the user's `ws` multiplier. Sqrt scale keeps the smallest
// flows ≥1px even after scaling.
const BASE_MAX_RIBBON_PX = 56
// Vertical gap between vehicle-type ribbons within a crossing.
const STACK_GAP_PX = 1.5


const ATTR = ''  // Rendered once in JSX below; suppress Leaflet's built-in box.

const MAP_HEIGHT_KEY = 'bt-flow-map-height'
// Default to 80 vh capped so the BT map dominates the viewport on first load
// without scrolling the page off the title — user can drag to taste, and the
// height persists in sessionStorage.
function defaultMapHeight(): number {
  if (typeof window === 'undefined') return 720
  return Math.min(Math.round(window.innerHeight * 0.8), 1100)
}
const MIN_HEIGHT = 320
const MAX_HEIGHT = 1400

interface Props {
  rows: TrafficRow[]
  /** Crossings to display — same `c=` URL state as TrafficPlot. Empty
   *  array is treated as "all selected" (consistent with the plots). */
  selectedCrossings?: string[]
  /** Setter for the same `c=` URL state. When provided, clicking a ribbon
   *  pins that crossing (re-click clears). */
  setSelectedCrossings?: (crossings: string[]) => void
  /** Vehicle types to stack in each ribbon — same `v=` URL state. */
  selectedTypes?: string[]
  /** Chip-style narrowing badges, lifted from `BridgeTunnel` so the map
   *  shows the same `Lincoln × Autos ×` indicator as the plots above. */
  subtitleNode?: React.ReactNode
  /** Hovered crossing (full name). Shared with `TrafficPlot` via the
   *  `BridgeTunnel` parent — hovering a map ribbon brushes the bar chart
   *  + by-month plot + chip; hovering a legend item highlights the map
   *  ribbon. Bidirectional brushing. */
  hoverCrossing?: string | null
  setHoverCrossing?: (crossing: string | null) => void
}

interface FlowProps {
  crossing: string
  type: string
  count: number
  color: string
}

type YM = { year: number, month: string }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

interface VolumesData {
  /** The (year, month) actually rendered — either the URL-selected one or
   *  the latest in the data if no URL state. `null` when there are no rows. */
  shown: YM | null
  /** Latest (year, month) in the data — used as fallback when no URL state
   *  and to label the "←latest" reset action. */
  latest: YM | null
  /** Per-(crossing, type) volume for the `shown` month. */
  volumes: Map<string, number>
  /** Max volume across all (crossing, type) for the `shown` month — drives
   *  ribbon-width scaling. */
  maxVol: number
  /** All distinct years present in the data, ascending. */
  yearsAvailable: number[]
  /** Months available for the `shown` year, in calendar order. */
  monthsForYear: string[]
  /** Months available for an arbitrary year — used by the year-change
   *  handler to snap the month to a valid one when crossing years. */
  monthsForYearOf: (year: number) => string[]
}

// Shared data extraction. When `ym` is set AND valid (data exists for that
// year+month), returns that month's volumes; otherwise falls back to the
// data's latest month. Invalid URL state is silently coerced — `shown` is
// always a valid (year, month) tuple (or `null` when there are no rows).
function useVolumesData(rows: TrafficRow[], ym: YM | null): VolumesData {
  return useMemo(() => {
    if (!rows.length) {
      const empty: VolumesData = {
        shown: null, latest: null, volumes: new Map(), maxVol: 0,
        yearsAvailable: [], monthsForYear: [], monthsForYearOf: () => [],
      }
      return empty
    }
    // Pre-compute available months per year, so we can validate `ym` and
    // serve `monthsForYearOf` cheaply.
    const monthsByYear = new Map<number, Set<string>>()
    for (const row of rows) {
      let ms = monthsByYear.get(row.year)
      if (!ms) { ms = new Set(); monthsByYear.set(row.year, ms) }
      ms.add(row.month)
    }
    const last = rows[rows.length - 1]
    const latest: YM = { year: last.year, month: last.month }
    const shown: YM = (ym && monthsByYear.get(ym.year)?.has(ym.month)) ? ym : latest
    const volumes = new Map<string, number>()
    for (const row of rows) {
      if (row.year !== shown.year || row.month !== shown.month) continue
      const key = `${row.crossing}|${row.type}`
      volumes.set(key, (volumes.get(key) ?? 0) + row.count)
    }
    let maxVol = 0
    for (const v of volumes.values()) if (v > maxVol) maxVol = v
    const yearsAvailable = [...monthsByYear.keys()].sort((a, b) => a - b)
    const monthsForYearOf = (year: number) =>
      MONTHS.filter(m => monthsByYear.get(year)?.has(m))
    const monthsForYear = monthsForYearOf(shown.year)
    return { shown, latest, volumes, maxVol, yearsAvailable, monthsForYear, monthsForYearOf }
  }, [rows, ym])
}

function monthYearLabel(latest: { year: number, month: string } | null): string {
  return latest ? `${latest.month} '${String(latest.year).slice(-2)}` : '—'
}

interface BuildOpts {
  maxRibbonPx: number
  bodyLen: number
  /** Vehicle types to stack in each ribbon. Non-selected types are dropped
   *  from both width computation and rendering, so a single-type narrowing
   *  yields a single-band ribbon with no leftover space for the others. */
  types: readonly string[]
}

/** Stretch a NJ→NY path back from its destination (NY end held fixed) so the
 *  visible ribbon is `scale×` as long. Multi-waypoint paths keep their shape
 *  — every NJ-side waypoint moves proportionally further from the NY end. */
function scalePath(path: LatLon[], scale: number): LatLon[] {
  if (scale === 1 || path.length < 2) return path
  const [endLat, endLon] = path[path.length - 1]
  return path.map(([lat, lon], i) =>
    i === path.length - 1
      ? [lat, lon] as LatLon
      : [endLat + (lat - endLat) * scale, endLon + (lon - endLon) * scale] as LatLon
  )
}

/** Build ribbon GeoJSON features for a subset of crossings at the given zoom. */
function buildRibbonFeatures(
  crossings: string[],
  paths: Record<string, LatLon[]>,
  volumes: Map<string, number>,
  maxVol: number,
  zoom: number,
  refLat: number,
  { maxRibbonPx, bodyLen, types }: BuildOpts,
): GeoJSON.Feature<GeoJSON.Polygon, FlowProps>[] {
  if (maxVol === 0) return []
  // sqrt scale compresses the GWB-autos-vs-Bayonne-buses dynamic range
  // (~5 orders of magnitude) into something legible.
  const widthOf = (vol: number) =>
    vol > 0 ? Math.max(1, Math.sqrt(vol / maxVol) * maxRibbonPx) : 0

  const features: GeoJSON.Feature<GeoJSON.Polygon, FlowProps>[] = []
  for (const crossing of crossings) {
    const baseRaw = paths[crossing]
    if (!baseRaw) continue
    const basePath = smoothPath(scalePath(baseRaw, bodyLen), 12).path
    const widths = types.map(t => widthOf(volumes.get(`${crossing}|${t}`) ?? 0))
    // Stack offsets perpendicular to the flow.
    const totalW = widths.reduce((a, b) => a + b, 0)
      + STACK_GAP_PX * Math.max(0, widths.filter(w => w > 0).length - 1)
    let acc = -totalW / 2
    const centerOffsets: number[] = []
    for (let i = 0; i < widths.length; i++) {
      if (widths[i] === 0) { centerOffsets.push(0); continue }
      acc += widths[i] / 2
      centerOffsets.push(acc)
      acc += widths[i] / 2 + STACK_GAP_PX
    }

    for (let i = 0; i < types.length; i++) {
      const type = types[i]
      const count = volumes.get(`${crossing}|${type}`) ?? 0
      if (count <= 0) continue
      const width = widths[i]
      const offsetPx = centerOffsets[i]
      const offsetUnits = offsetPx === 0 ? 0 : pxToDeg(offsetPx, zoom, 1, refLat) / 0.0004
      const path: LatLon[] = offsetPath(basePath, offsetUnits)
      const hw = pxToHalfDeg(width, zoom, 1, refLat)
      const ring = ribbonArrow(path, hw, refLat, { widthPx: width })
      if (!ring.length) continue
      features.push({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [ring as [number, number][]] },
        properties: { crossing, type, count, color: VEHICLE_TYPE_COLORS[type] },
      })
    }
  }
  return features
}

function ribbonGeoJSONLayer(
  features: GeoJSON.Feature<GeoJSON.Polygon, FlowProps>[],
  onCrossingClick?: (crossing: string) => void,
  onCrossingHover?: (crossing: string | null) => void,
): L.GeoJSON {
  const fc: GeoJSON.FeatureCollection<GeoJSON.Polygon, FlowProps> = {
    type: 'FeatureCollection',
    features,
  }
  const geo = L.geoJSON(fc, {
    style: (f) => ({
      fillColor: (f!.properties as FlowProps).color,
      fillOpacity: 0.85,
      color: (f!.properties as FlowProps).color,
      weight: 0,
    }),
    onEachFeature: (f, layer) => {
      const p = f.properties as FlowProps
      layer.bindTooltip(
        `<strong>${p.crossing}</strong><br>${p.type}: ${p.count.toLocaleString()}`,
        { sticky: true, direction: 'top' },
      )
      if (onCrossingClick) {
        layer.on('click', () => onCrossingClick(p.crossing))
      }
      if (onCrossingHover) {
        layer.on('mouseover', () => onCrossingHover(p.crossing))
        layer.on('mouseout', () => onCrossingHover(null))
      }
    },
  })
  return geo
}

/** Apply fade to ribbon layers per the `emphasized` set. When `emphasized`
 *  is null, no fade (all bright); otherwise the crossings in the set stay
 *  at full opacity and the rest fade to a hint. Imperative + per-feature so
 *  the parent geoJSON layer doesn't rebuild on every hover/pin change. */
function applyRibbonFade(layer: L.GeoJSON, emphasized: Set<string> | null): void {
  layer.eachLayer(l => {
    const f = (l as L.GeoJSON & { feature?: GeoJSON.Feature<GeoJSON.Geometry, FlowProps> }).feature
    if (!f) return
    const isMatch = !emphasized || emphasized.has(f.properties.crossing)
    ;(l as L.Path).setStyle({ fillOpacity: isMatch ? 0.85 : 0.18 })
  })
}

/** Toggle the `bt-label-dim` (fade non-emphasized) and `bt-label-pinned`
 *  (bolded border on the single click-pin) classes on each label marker.
 *  The label group's iteration order matches the path-having subset of
 *  `crossings` used to build it (see `crossingLabelsLayer`). */
function applyLabelStyles(
  group: L.LayerGroup,
  crossings: string[],
  paths: Record<string, LatLon[]>,
  emphasized: Set<string> | null,
  pinnedCrossing: string | null,
): void {
  const labeled = crossings.filter(c => paths[c])
  let i = 0
  group.eachLayer(l => {
    const crossing = labeled[i++]
    const el = (l as L.Marker).getElement()
    if (!el) return
    const dim = emphasized !== null && !emphasized.has(crossing)
    el.classList.toggle('bt-label-dim', dim)
    el.classList.toggle('bt-label-pinned', crossing === pinnedCrossing)
  })
}

/** Format a vehicle count for the dst-end label. Three-digit precision
 *  (e.g. 5.2M, 320k, 12k) — labels stay narrow enough to stack 3-deep
 *  without dominating the map. */
function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`
  return n.toLocaleString()
}

type LabelSide = 'right' | 'left' | 'above' | 'below' | 'above-right' | 'below-right'
type LabelPos = 'dst' | 'base'

/** Per-crossing label anchor side. Two configs:
 *  - `dst` (default): labels at NY-end arrow tips. Anchor side avoids
 *    cross-crossing overlaps + map-edge clipping.
 *  - `base`: labels at NJ-end arrow starts. All anchors go `left` (NJ-side
 *    space) so labels don't sit on top of the arrow bodies. Lincoln/Holland
 *    stagger above/below to avoid stacking. */
const CROSSING_LABEL_SIDE_DST: Record<string, LabelSide> = {
  'George Washington Bridge': 'right',
  'Lincoln Tunnel': 'above-right',
  'Holland Tunnel': 'below-right',
  'Bayonne Bridge': 'right',
  'Goethals Bridge': 'left',
  'Outerbridge Crossing': 'above',
}
const CROSSING_LABEL_SIDE_BASE: Record<string, LabelSide> = {
  'George Washington Bridge': 'left',
  'Lincoln Tunnel': 'left',
  'Holland Tunnel': 'left',
  // Bayonne base is just east of Holland base — going `right` separates
  // them at zoomed-out views where their NJ-side bases otherwise overlap.
  'Bayonne Bridge': 'right',
  'Goethals Bridge': 'left',
  'Outerbridge Crossing': 'left',
}

/** Build a layer group of dst-end labels: each shows the crossing name + a
 *  per-vehicle-type breakdown of the latest month's counts (selected types
 *  only). Anchor side per crossing (see `CROSSING_LABEL_SIDE`) routes
 *  labels into nearby empty space to avoid mutual overlap and map-edge
 *  clipping at the default zoom. */
function crossingLabelsLayer(
  crossings: string[],
  paths: Record<string, LatLon[]>,
  bodyLen: number,
  volumes: Map<string, number>,
  types: readonly string[],
  labelPos: LabelPos,
): L.LayerGroup {
  const group = L.layerGroup()
  const sideMap = labelPos === 'base' ? CROSSING_LABEL_SIDE_BASE : CROSSING_LABEL_SIDE_DST
  for (const crossing of crossings) {
    const baseRaw = paths[crossing]
    if (!baseRaw) continue
    const scaled = scalePath(baseRaw, bodyLen)
    // `dst` → arrow tip (last point); `base` → NJ-side start (first point,
    // which scalePath has stretched out to bodyLen× distance from the tip).
    const anchor = labelPos === 'base' ? scaled[0] : scaled[scaled.length - 1]
    const text = BT_CROSSING_LABELS[crossing] ?? crossing
    const side = sideMap[crossing] ?? 'right'
    const rows = types.map(t => {
      const v = volumes.get(`${crossing}|${t}`) ?? 0
      const color = VEHICLE_TYPE_COLORS[t]
      const abbrev = t === 'Automobiles' ? 'Autos' : t
      return `<div class="bt-label-row"><span class="bt-label-sw" style="background:${color}"></span>` +
        `<span class="bt-label-type">${abbrev}</span>` +
        `<span class="bt-label-val">${formatCount(v)}</span></div>`
    }).join('')
    // Wrap content in an inner div so we can apply `transform` to position
    // the label box relative to the marker — Leaflet sets `transform:
    // translate3d(...)` inline on the outer marker element to put it at the
    // tip's lat/lng, so any `transform` on the OUTER class would override
    // Leaflet's positioning and pin the whole label to the map origin.
    // Inline `--c` so `.bt-label-pinned` can style the border in this
    // crossing's color without a per-crossing CSS rule.
    const color = CROSSING_PALETTE[crossing] ?? '#fff'
    const icon = L.divIcon({
      className: `bt-crossing-label bt-label-side-${side}`,
      html: `<div class="bt-label-inner" style="--c:${color}">` +
        `<div class="bt-label-name">${text}</div>${rows}` +
        `</div>`,
      iconSize: undefined as unknown as L.PointExpression,
      iconAnchor: [0, 0],
    })
    L.marker([anchor[0], anchor[1]], { icon, interactive: false, keyboard: false }).addTo(group)
  }
  return group
}

interface ControlsProps {
  widthScale: number
  setWidthScale: (v: number) => void
  bodyLen: number
  setBodyLen: (v: number) => void
  edit: boolean
  setEdit: (v: boolean) => void
  labelPos: LabelPos
  setLabelPos: (v: LabelPos) => void
  onExport: () => void
  onReset: () => void
}

function MapControls(p: ControlsProps) {
  return (
    <details className="bt-flow-controls-wrap">
      <Tooltip content="Map display settings">
        <summary className="bt-flow-controls-summary" aria-label="Map display settings">
          <span className="bt-flow-gear" aria-hidden="true">⚙</span>
        </summary>
      </Tooltip>
      <div className="bt-flow-controls">
      <Tooltip content="Multiplier on ribbon widths.">
        <label>
          <span>Width</span>
          <input
            type="range" min={0.2} max={WIDTH_SCALE_MAX} step={0.1}
            value={p.widthScale}
            onChange={e => p.setWidthScale(parseFloat(e.target.value))}
          />
          <span className="bt-flow-controls-value">{p.widthScale.toFixed(1)}×</span>
        </label>
      </Tooltip>
      <Tooltip content="Stretches the ribbon body backwards from the NY-side destination; NY-end held fixed.">
        <label>
          <span>Length</span>
          <input
            type="range" min={0.5} max={BODY_LEN_MAX} step={0.1}
            value={p.bodyLen}
            onChange={e => p.setBodyLen(parseFloat(e.target.value))}
            disabled={p.edit}
          />
          <span className="bt-flow-controls-value">{p.bodyLen.toFixed(1)}×</span>
        </label>
      </Tooltip>
      <Tooltip content="Move per-crossing labels to the NJ-side start of each arrow (out of the arrow body) instead of the NY-side tip.">
        <label>
          <input
            type="checkbox"
            checked={p.labelPos === 'base'}
            onChange={e => p.setLabelPos(e.target.checked ? 'base' : 'dst')}
          />
          <span>Labels at base</span>
        </label>
      </Tooltip>
      <Tooltip content="Edit mode: drag the per-waypoint handles to reposition each crossing's path. The Length slider is locked while editing — dragend inverse-scales drops back to 1× coords so the JSON export round-trips cleanly.">
        <label>
          <input
            type="checkbox"
            checked={p.edit}
            onChange={e => p.setEdit(e.target.checked)}
          />
          <span>Edit paths</span>
        </label>
      </Tooltip>
      {p.edit && (
        <>
          <button type="button" className="bt-flow-controls-btn" onClick={p.onExport}>
            Export JSON
          </button>
          <button type="button" className="bt-flow-controls-btn" onClick={p.onReset}>
            Reset
          </button>
        </>
      )}
      </div>
    </details>
  )
}

// =============================================================================
// Default export: single tall map covering the full BT bbox.
// =============================================================================

const DEFAULT_WIDTH_SCALE = 2
const DEFAULT_BODY_LEN = 4
const WIDTH_SCALE_MAX = 4
const BODY_LEN_MAX = 10
const widthScaleParam = {
  encode: (v: number) => v === DEFAULT_WIDTH_SCALE ? undefined : v.toFixed(1),
  decode: (s: string | undefined) => s !== undefined ? parseFloat(s) : DEFAULT_WIDTH_SCALE,
}
const bodyLenParam = {
  encode: (v: number) => v === DEFAULT_BODY_LEN ? undefined : v.toFixed(1),
  decode: (s: string | undefined) => s !== undefined ? parseFloat(s) : DEFAULT_BODY_LEN,
}
const editParam = {
  encode: (v: boolean) => v ? '1' : undefined,
  decode: (s: string | undefined) => s === '1',
}
// Default is `base` (NJ-side arrow starts) — labels stay clear of the arrow
// bodies and don't fight for the dense NYC tip area. `dst` is opt-in via the
// Settings checkbox.
const labelPosParam = {
  encode: (v: LabelPos) => v === 'base' ? undefined : v,
  decode: (s: string | undefined): LabelPos => s === 'dst' ? 'dst' : 'base',
}

// `ym=YYMM` URL state for the date the map shows. Absent → fall back to the
// latest data month (so the "default" is always current without baking a
// date into the URL on every share). `YY` is interpreted as `20YY` since
// the data starts in 2011 — no two-century ambiguity in practice.
// Decode also accepts the legacy `YYYY-MM` form for backward-compat.
const MONTH_IDX: Record<string, number> = MONTHS.reduce(
  (acc, m, i) => { acc[m] = i; return acc },
  {} as Record<string, number>,
)
const ymParam = {
  encode: (v: YM | null) => {
    if (!v) return undefined
    const idx = MONTH_IDX[v.month]
    if (idx === undefined) return undefined
    const yy = String(v.year % 100).padStart(2, '0')
    const mm = String(idx + 1).padStart(2, '0')
    return `${yy}${mm}`
  },
  decode: (s: string | undefined): YM | null => {
    if (!s) return null
    // New: YYMM
    let m = s.match(/^(\d{2})(\d{2})$/)
    if (m) {
      const year = 2000 + parseInt(m[1], 10)
      const idx = parseInt(m[2], 10) - 1
      if (idx < 0 || idx > 11) return null
      return { year, month: MONTHS[idx] }
    }
    // Legacy: YYYY-MM
    m = s.match(/^(\d{4})-(\d{1,2})$/)
    if (m) {
      const year = parseInt(m[1], 10)
      const idx = parseInt(m[2], 10) - 1
      if (!Number.isFinite(year) || idx < 0 || idx > 11) return null
      return { year, month: MONTHS[idx] }
    }
    return null
  },
}

// Viewport-responsive initial view. Two anchors hand-picked so each
// resolves to an INTEGER zoom (no fractional-zoom tile gridline artifacts
// on CARTO dark tiles): mobile is zoomed-out further west so all 6
// crossings still fit a narrow phone column; desktop sits tighter on NYC.
// Lat/lng interpolate linearly between anchors based on viewport width;
// zoom step-changes at the midpoint of the two breakpoints.
const LLZ_MOBILE: LLZ  = { lat: 40.7182, lng: -74.2077, zoom: 10 }
const LLZ_DESKTOP: LLZ = { lat: 40.7171, lng: -74.1570, zoom: 11 }
const VW_MOBILE = 425
const VW_DESKTOP = 1280
function defaultLlzForVw(vw: number): LLZ {
  const t = Math.max(0, Math.min(1, (vw - VW_MOBILE) / (VW_DESKTOP - VW_MOBILE)))
  const lat = LLZ_MOBILE.lat + (LLZ_DESKTOP.lat - LLZ_MOBILE.lat) * t
  const lng = LLZ_MOBILE.lng + (LLZ_DESKTOP.lng - LLZ_MOBILE.lng) * t
  // Zoom is integer (fractional zoom causes tile-gridline artifacts). Step
  // at the midpoint so the wider half of the interp range gets the closer
  // zoom and the narrower half gets the wider-fitting one.
  const zoom = t < 0.5 ? LLZ_MOBILE.zoom : LLZ_DESKTOP.zoom
  return { lat, lng, zoom }
}
// Wrap use-prms's built-in `llzParam` so a MISSING `llz=` decodes to
// `null` (lets us fall back to `defaultLlzForVw` at init time) instead of
// the static default that `llzParam` would otherwise return.
const llzWrapped = (() => {
  const inner = llzParam({ default: LLZ_DESKTOP })
  return {
    encode: (v: LLZ | null) => v ? inner.encode(v) : undefined,
    decode: (s: string | undefined): LLZ | null =>
      s === undefined || s === '' ? null : inner.decode(s),
  }
})()

const PATHS_EDIT_KEY = 'bt-flow-paths-edit'

/** Format edited paths as a JSON-ish snippet ready to paste into
 *  `bt-crossings-geo.ts` over the existing `BT_CROSSING_PATHS` body. */
function formatPathsForExport(paths: Record<string, LatLon[]>): string {
  const lines: string[] = []
  for (const [crossing, path] of Object.entries(paths)) {
    lines.push(`  '${crossing}': [`)
    for (const [lat, lon] of path) {
      lines.push(`    [${lat.toFixed(4)}, ${lon.toFixed(4)}],`)
    }
    lines.push(`  ],`)
  }
  return `{\n${lines.join('\n')}\n}`
}

/** Draggable handle layer for edit mode. Each waypoint of each crossing gets
 *  a marker placed at its scaled (visible) position so handles overlay the
 *  rendered ribbon; on drag we inverse-scale back to the underlying coord
 *  before updating state, so the JSON export round-trips cleanly regardless
 *  of the current `bodyLen`. The 3 sub-ribbons per crossing share one path,
 *  so dragging any waypoint rotates the whole group.
 *
 *  Dragging the NY-end (last) handle preserves the other waypoints' VISIBLE
 *  positions by compensating their stored coords for the moved end —
 *  otherwise scalePath would re-stretch them from the new end at `bodyLen`
 *  and they'd jump by (1 - bodyLen)× the end's delta (e.g. at bodyLen=4,
 *  a 1° end drag would jump the other handles 3° the *opposite* way). */
function buildEditHandles(
  paths: Record<string, LatLon[]>,
  bodyLen: number,
  onPathChange: (crossing: string, path: LatLon[]) => void,
): L.LayerGroup {
  const group = L.layerGroup()
  for (const [crossing, path] of Object.entries(paths)) {
    const color = CROSSING_PALETTE[crossing] ?? '#ffeb3b'
    const scaled = scalePath(path, bodyLen)
    const endIdx = path.length - 1
    path.forEach((_, idx) => {
      const [vlat, vlon] = scaled[idx]
      const icon = L.divIcon({
        className: 'bt-edit-handle',
        html: `<div style="--c:${color}"></div>`,
        iconSize: [14, 14],
        iconAnchor: [7, 7],
      })
      const m = L.marker([vlat, vlon], { icon, draggable: true, autoPan: true })
      m.bindTooltip(`${crossing} · pt ${idx}`, { direction: 'top' })
      // Commit only on `dragend` — committing mid-drag would re-run the
      // effect that built this marker and tear its DOM down under Leaflet's
      // drag handler. Handles still move smoothly during the drag because
      // Leaflet updates the icon position directly; ribbons snap on release.
      m.on('dragend', () => {
        const ll = m.getLatLng()
        const [endLat, endLon] = path[endIdx]
        if (idx === endIdx) {
          // END drag: move the end + translate other points' STORED coords
          // so their visible positions stay put under scalePath. Derivation:
          //   visible_i = endOld + (stored_i - endOld) * k         (current)
          //   visible_i = endNew + (stored_i_new - endNew) * k     (want)
          // → stored_i_new = stored_i + (endNew - endOld) * (1 - 1/k)
          const dLat = ll.lat - endLat
          const dLon = ll.lng - endLon
          const factor = bodyLen === 0 ? 0 : 1 - 1 / bodyLen
          const next: LatLon[] = path.map((p, i) =>
            i === endIdx
              ? [ll.lat, ll.lng]
              : [p[0] + dLat * factor, p[1] + dLon * factor] as LatLon
          )
          onPathChange(crossing, next)
        } else {
          // Non-end drag: inverse-scale the single dragged point.
          const stored: LatLon = bodyLen === 0
            ? [ll.lat, ll.lng]
            : [endLat + (ll.lat - endLat) / bodyLen, endLon + (ll.lng - endLon) / bodyLen]
          const next: LatLon[] = path.map((p, i) => (i === idx ? stored : p))
          onPathChange(crossing, next)
        }
      })
      group.addLayer(m)
    })
  }
  return group
}

export default function BTFlowMap({
  rows, selectedCrossings, setSelectedCrossings, selectedTypes,
  subtitleNode, hoverCrossing, setHoverCrossing,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  useNoNativeTitles(containerRef)
  const mapRef = useRef<L.Map | null>(null)
  const tileRef = useRef<L.TileLayer | null>(null)
  const layerRef = useRef<L.GeoJSON | null>(null)
  const labelsRef = useRef<L.LayerGroup | null>(null)
  const handlesRef = useRef<L.LayerGroup | null>(null)
  const dark = useDark()

  const [widthScale, setWidthScale] = useUrlState<number>('ws', widthScaleParam)
  const [bodyLen, setBodyLen] = useUrlState<number>('blen', bodyLenParam)
  const [edit, setEdit] = useUrlState<boolean>('edit', editParam)
  const [labelPos, setLabelPos] = useUrlState<LabelPos>('lp', labelPosParam)
  const [llz, setLlz] = useUrlState<LLZ | null>('llz', llzWrapped)
  // Keep the latest setter in a ref so the init-once map effect doesn't need
  // to re-run when use-prms hands back a new setter identity.
  const setLlzRef = useRef(setLlz)
  setLlzRef.current = setLlz
  // Snapshot the URL-loaded llz for the init effect (so it's not re-read on
  // subsequent renders, which would fight user pan/zoom).
  const initialLlzRef = useRef(llz)
  const [height, setHeight] = useState<number>(() => {
    if (typeof sessionStorage === 'undefined') return defaultMapHeight()
    const stored = sessionStorage.getItem(MAP_HEIGHT_KEY)
    const n = stored ? parseInt(stored, 10) : NaN
    return Number.isFinite(n) ? n : defaultMapHeight()
  })
  // Live edits to the path waypoints. Persisted in sessionStorage so edits
  // survive reloads within the same tab — clear by hitting "Reset" or by
  // committing the JSON back into `bt-crossings-geo.ts`.
  const [paths, setPaths] = useState<Record<string, LatLon[]>>(() => {
    if (typeof sessionStorage !== 'undefined') {
      const stored = sessionStorage.getItem(PATHS_EDIT_KEY)
      if (stored) {
        try { return JSON.parse(stored) } catch { /* fall through */ }
      }
    }
    return structuredClone(BT_CROSSING_PATHS)
  })

  const [ym, setYm] = useUrlState<YM | null>('ym', ymParam)
  const { shown, latest, volumes, maxVol, yearsAvailable, monthsForYear, monthsForYearOf } = useVolumesData(rows, ym)
  const isLatest = ym === null
  // If the URL had an invalid `ym` (e.g. `ym=2604` when April 2026 has no
  // data), `shown` already coerced to `latest`. Sync the URL too so the
  // address bar matches the rendered state — clearing `ym` if we landed on
  // `latest` (cleanest URL), or rewriting to the validated value otherwise.
  useEffect(() => {
    if (!ym || !shown || !latest) return
    if (ym.year === shown.year && ym.month === shown.month) return
    const isLatestNow = shown.year === latest.year && shown.month === latest.month
    setYm(isLatestNow ? null : shown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ym, shown, latest])
  // Year-change handler: snap the month to one that exists for the new year
  // (latest available) so we never end up at an invalid combo.
  const onYearChange = (newYear: number) => {
    if (!shown) return
    const months = monthsForYearOf(newYear)
    if (!months.length) return
    const newMonth = months.includes(shown.month) ? shown.month : months[months.length - 1]
    setYm({ year: newYear, month: newMonth })
  }
  // Month-change handler: month dropdown is already constrained to
  // `monthsForYear`, so the picked value is always valid for `shown.year`.
  const onMonthChange = (newMonth: string) => {
    if (!shown) return
    setYm({ year: shown.year, month: newMonth })
  }
  const refLat = (BT_BBOX.minLat + BT_BBOX.maxLat) / 2
  // Empty array (URL state default) = all selected — same convention as the
  // plots above (see `activeCrossings`/`activeTypes` in `BridgeTunnel`).
  const activeTypes = useMemo(
    () => (selectedTypes && selectedTypes.length > 0) ? selectedTypes : [...VEHICLE_TYPES],
    [selectedTypes],
  )
  // Map ALWAYS renders all 6 crossings — narrowing is visual (fade
  // non-selected ribbons + dim non-selected labels), not data-filtering. The
  // pinned crossing also gets a colored border on its label to distinguish
  // "click-pinned" from "hover-highlighted" (mirrors how plot LIs go bold
  // when click-pinned vs. just fade-others on hover).
  const crossings = useMemo(() => Object.keys(paths), [paths])
  const allCrossingsCount = crossings.length
  // What gets the full-opacity emphasis. Hover beats pin (transient focus
  // overrides persistent narrowing). When neither is active, no fade.
  const emphasizedSet = useMemo<Set<string> | null>(() => {
    if (hoverCrossing) return new Set([hoverCrossing])
    if (selectedCrossings && selectedCrossings.length > 0 && selectedCrossings.length < allCrossingsCount) {
      return new Set(selectedCrossings)
    }
    return null
  }, [hoverCrossing, selectedCrossings, allCrossingsCount])
  // Single-crossing click-pin (or dropdown "Only X") — the bold border on
  // the label. Independent of hover (the pin status persists during hover).
  const pinnedCrossing = useMemo<string | null>(() => {
    return selectedCrossings && selectedCrossings.length === 1 ? selectedCrossings[0] : null
  }, [selectedCrossings])
  const buildOpts: BuildOpts = useMemo(
    () => ({ maxRibbonPx: BASE_MAX_RIBBON_PX * widthScale, bodyLen, types: activeTypes }),
    [widthScale, bodyLen, activeTypes],
  )

  // Stash path edits into SS so a reload doesn't lose them.
  useEffect(() => {
    if (typeof sessionStorage === 'undefined') return
    const same = JSON.stringify(paths) === JSON.stringify(BT_CROSSING_PATHS)
    if (same) sessionStorage.removeItem(PATHS_EDIT_KEY)
    else sessionStorage.setItem(PATHS_EDIT_KEY, JSON.stringify(paths))
  }, [paths])

  const updatePath = (crossing: string, path: LatLon[]) => {
    setPaths(prev => ({ ...prev, [crossing]: path }))
  }
  const resetPaths = () => setPaths(structuredClone(BT_CROSSING_PATHS))
  const exportPaths = async () => {
    const text = formatPathsForExport(paths)
    try {
      await navigator.clipboard.writeText(text)
      // eslint-disable-next-line no-alert
      alert('Path JSON copied to clipboard.')
    } catch {
      // eslint-disable-next-line no-alert
      prompt('Copy this JSON into bt-crossings-geo.ts:', text)
    }
  }

  // Init map once. Pan/zoom enabled (drag + wheel + zoom buttons). If the
  // URL had an `llz=` value, restore that view; otherwise use `DEFAULT_LLZ`
  // (an integer-zoom view chosen to fit all crossings without tile gridline
  // artifacts). Subsequent container resizes call `invalidateSize` so user
  // pan/zoom isn't clobbered. Every user pan/zoom syncs the new view back
  // to `llz=` so the URL is shareable + can drive new defaults.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = L.map(containerRef.current, {
      zoomSnap: 0.25,
      zoomControl: true,
      attributionControl: false,
      scrollWheelZoom: true,
    })
    const initial = initialLlzRef.current
      ?? defaultLlzForVw(typeof window === 'undefined' ? VW_DESKTOP : window.innerWidth)
    map.setView([initial.lat, initial.lng], initial.zoom)
    mapRef.current = map
    const ro = new ResizeObserver(() => map.invalidateSize())
    ro.observe(containerRef.current)
    // Sync every moveend back to the URL. Skip the very first moveend (from
    // the init setView/fitBounds above) so an auto-fit on a clean URL
    // doesn't immediately bake the auto-chosen zoom into the URL.
    let skipFirst = true
    const onMoveEnd = () => {
      if (skipFirst) { skipFirst = false; return }
      const c = map.getCenter()
      setLlzRef.current({ lat: c.lat, lng: c.lng, zoom: map.getZoom() })
    }
    map.on('moveend', onMoveEnd)
    return () => {
      ro.disconnect()
      map.off('moveend', onMoveEnd)
      if (labelsRef.current) { labelsRef.current.remove(); labelsRef.current = null }
      map.remove()
      mapRef.current = null
    }
  }, [])

  // Crossing-name labels: re-render when paths or bodyLen change so they
  // track the visible NJ end of each ribbon.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (labelsRef.current) labelsRef.current.remove()
    labelsRef.current = crossingLabelsLayer(crossings, paths, bodyLen, volumes, activeTypes, labelPos).addTo(map)
  }, [crossings, paths, bodyLen, volumes, activeTypes, labelPos])

  // Edit-mode draggable handles; placed at the scaled (visible) positions so
  // they overlay the rendered ribbons.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (handlesRef.current) { handlesRef.current.remove(); handlesRef.current = null }
    if (edit) handlesRef.current = buildEditHandles(paths, bodyLen, updatePath).addTo(map)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edit, paths, bodyLen])

  // Tile layer follows theme.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (tileRef.current) tileRef.current.remove()
    tileRef.current = L.tileLayer(dark ? TILE_DARK : TILE_LIGHT, {
      attribution: ATTR,
      maxZoom: TILE_MAX_ZOOM,
    }).addTo(map)
  }, [dark])

  // Click any ribbon → toggle that crossing as the sole selection (re-click
  // when it's already the only one clears narrowing). Same `c=` URL state
  // as TrafficPlot's dropdown / legend-click, so the gesture composes with
  // the plots above without divergence.
  const onCrossingClick = (crossing: string) => {
    if (!setSelectedCrossings) return
    const allCrossings = Object.keys(BT_CROSSING_PATHS)
    const isOnlyThis = selectedCrossings?.length === 1 && selectedCrossings[0] === crossing
    setSelectedCrossings(isOnlyThis ? allCrossings : [crossing])
  }

  const onCrossingHover = (crossing: string | null) => setHoverCrossing?.(crossing)

  // Draw ribbons whenever volumes, zoom, paths, or control values change.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !latest) return
    const redraw = () => {
      if (layerRef.current) layerRef.current.remove()
      const features = buildRibbonFeatures(crossings, paths, volumes, maxVol, map.getZoom(), refLat, buildOpts)
      layerRef.current = ribbonGeoJSONLayer(features, onCrossingClick, onCrossingHover).addTo(map)
      // Re-apply current emphasis/pin styling so a data-driven rebuild
      // doesn't reset the visual state mid-interaction.
      applyRibbonFade(layerRef.current, emphasizedSet)
    }
    redraw()
    map.on('zoomend', redraw)
    return () => { map.off('zoomend', redraw); if (layerRef.current) layerRef.current.remove() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crossings, paths, volumes, maxVol, latest, refLat, buildOpts, selectedCrossings, setSelectedCrossings, setHoverCrossing])

  // Apply emphasis-driven fade + pinned border whenever the shared state
  // changes (hover OR pin). Hover signal is bi-directional (legend hover on
  // TrafficPlot also reaches here via the parent), so this responds to
  // both external and self-originated changes.
  useEffect(() => {
    if (layerRef.current) applyRibbonFade(layerRef.current, emphasizedSet)
    if (labelsRef.current) applyLabelStyles(labelsRef.current, crossings, paths, emphasizedSet, pinnedCrossing)
  }, [emphasizedSet, pinnedCrossing, crossings, paths])

  return (
    <div className="bt-flow-map">
      <h2 id="flow-map" className="bt-flow-map-title">
        Monthly traffic by crossing — {shown ? (
          <span className="bt-flow-ym-picker">
            <select
              className="bt-flow-ym-select"
              value={shown.month}
              onChange={e => onMonthChange(e.target.value)}
            >
              {monthsForYear.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
            <select
              className="bt-flow-ym-select"
              value={shown.year}
              onChange={e => onYearChange(parseInt(e.target.value, 10))}
            >
              {yearsAvailable.map(y => <option key={y} value={y}>{`'${String(y).slice(-2)}`}</option>)}
            </select>
            {!isLatest && (
              <button
                type="button"
                className="bt-flow-ym-reset"
                title="Reset to latest data month"
                onClick={() => setYm(null)}
              >
                ← latest
              </button>
            )}
          </span>
        ) : '—'}
        <span className="bt-flow-map-dir"> · eastbound (NY-bound) only</span>
      </h2>
      <div
        className="bt-flow-canvas"
        style={{ height }}
        onMouseUp={e => {
          // CSS `resize: vertical` is on this wrapper; capture the new height
          // on release so the React state matches the user's drag.
          const h = (e.currentTarget as HTMLDivElement).offsetHeight
          if (h !== height) {
            setHeight(h)
            sessionStorage.setItem(MAP_HEIGHT_KEY, String(h))
          }
        }}
      >
        <div ref={containerRef} className="bt-flow-single" />
        {/* Float the chip overlay OVER the map (top-left, beside zoom controls)
            instead of inserting it above as an in-flow element — otherwise the
            chip's height would shift the map down on each hover, the cursor
            falls off the ribbon, hover clears, map shifts back up, cursor
            re-enters ribbon — a many-Hz layout-hover-clear loop. */}
        {subtitleNode && (
          <div className="bt-flow-subtitle-overlay">{subtitleNode}</div>
        )}
      </div>
      <MapControls
        widthScale={widthScale}
        setWidthScale={setWidthScale}
        bodyLen={bodyLen}
        setBodyLen={setBodyLen}
        edit={edit}
        setEdit={setEdit}
        labelPos={labelPos}
        setLabelPos={setLabelPos}
        onExport={exportPaths}
        onReset={resetPaths}
      />
      <p className="bt-flow-map-attr">
        Maps: <a href="https://leafletjs.com/" target="_blank" rel="noopener">Leaflet</a> ·
        Tiles © <a href="https://stadiamaps.com/" target="_blank" rel="noopener">Stadia Maps</a> ·
        © <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> ·
        Data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors
      </p>
    </div>
  )
}

// =============================================================================
// Alternate layout: 2×2 grid of per-cluster panes. Useful for emphasizing
// individual crossings; opt in by importing this named export instead of the
// default. Each pane fits a fixed lat/lon viewport, and all panes share a
// single Leaflet zoom so ribbon widths remain physically comparable.
// =============================================================================

const PANE_GROUPS: {
  name: string
  crossings: string[]
  viewport: { lat: [number, number], lon: [number, number] }
}[] = [
  {
    name: 'GWB',
    crossings: ['George Washington Bridge'],
    viewport: { lat: [40.831, 40.872], lon: [-73.999, -73.921] },
  },
  {
    name: 'Hudson',
    crossings: ['Lincoln Tunnel', 'Holland Tunnel'],
    viewport: { lat: [40.708, 40.782], lon: [-74.058, -73.978] },
  },
  {
    name: 'KVK',
    crossings: ['Bayonne Bridge', 'Goethals Bridge'],
    viewport: { lat: [40.612, 40.668], lon: [-74.222, -74.108] },
  },
  {
    name: 'Outerbridge',
    crossings: ['Outerbridge Crossing'],
    viewport: { lat: [40.498, 40.548], lon: [-74.282, -74.215] },
  },
]

export function BTFlowMapPanes({ rows }: Props) {
  const dark = useDark()
  const { latest, volumes, maxVol } = useVolumesData(rows, null)
  const monthLabel = monthYearLabel(latest)

  // Each pane reports its highest-fitting zoom; we take the MIN so they all
  // render at the same physical scale.
  const paneZoomsRef = useRef<(number | null)[]>(PANE_GROUPS.map(() => null))
  const [sharedZoom, setSharedZoom] = useState<number | null>(null)
  const handlePaneIdealZoom = (idx: number, z: number) => {
    paneZoomsRef.current[idx] = z
    const all = paneZoomsRef.current
    if (all.every(v => v !== null)) {
      const min = Math.min(...(all as number[]))
      setSharedZoom(prev => (prev === null || Math.abs(prev - min) > 0.001 ? min : prev))
    }
  }

  return (
    <div className="bt-flow-map">
      <h2 id="flow-map" className="bt-flow-map-title">
        Monthly traffic by crossing — {monthLabel}
      </h2>
      <div className="bt-flow-map-row">
        {PANE_GROUPS.map((g, i) => (
          <BTFlowPane
            key={g.name}
            crossings={g.crossings}
            viewport={g.viewport}
            volumes={volumes}
            maxVol={maxVol}
            dark={dark}
            sharedZoom={sharedZoom}
            onIdealZoom={z => handlePaneIdealZoom(i, z)}
          />
        ))}
      </div>
      <p className="bt-flow-map-attr">
        Maps: <a href="https://leafletjs.com/" target="_blank" rel="noopener">Leaflet</a> ·
        Tiles © <a href="https://stadiamaps.com/" target="_blank" rel="noopener">Stadia Maps</a> ·
        © <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> ·
        Data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors
      </p>
    </div>
  )
}

interface PaneProps {
  crossings: string[]
  viewport: { lat: [number, number], lon: [number, number] }
  volumes: Map<string, number>
  maxVol: number
  dark: boolean
  sharedZoom: number | null
  onIdealZoom: (z: number) => void
}

function BTFlowPane({ crossings, viewport, volumes, maxVol, dark, sharedZoom, onIdealZoom }: PaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  useNoNativeTitles(containerRef)
  const mapRef = useRef<L.Map | null>(null)
  const tileRef = useRef<L.TileLayer | null>(null)
  const layerRef = useRef<L.GeoJSON | null>(null)
  const labelsRef = useRef<L.LayerGroup | null>(null)

  const bbox = useMemo(
    () => L.latLngBounds([viewport.lat[0], viewport.lon[0]], [viewport.lat[1], viewport.lon[1]]),
    [viewport],
  )
  const center: L.LatLngTuple = [
    (viewport.lat[0] + viewport.lat[1]) / 2,
    (viewport.lon[0] + viewport.lon[1]) / 2,
  ]
  const refLat = (viewport.lat[0] + viewport.lat[1]) / 2
  const paneBuildOpts: BuildOpts = useMemo(
    () => ({ maxRibbonPx: BASE_MAX_RIBBON_PX, bodyLen: 1, types: VEHICLE_TYPES }),
    [],
  )

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = L.map(containerRef.current, {
      zoomSnap: 0.25,
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      dragging: false,
      keyboard: false,
      touchZoom: false,
    })
    map.setView(center, 12)
    mapRef.current = map
    labelsRef.current = crossingLabelsLayer(crossings, BT_CROSSING_PATHS, 1, volumes, VEHICLE_TYPES, 'dst').addTo(map)
    const reportZoom = () => {
      map.invalidateSize()
      onIdealZoom(map.getBoundsZoom(bbox, true))
    }
    const ro = new ResizeObserver(reportZoom)
    ro.observe(containerRef.current)
    reportZoom()
    return () => {
      ro.disconnect()
      if (labelsRef.current) { labelsRef.current.remove(); labelsRef.current = null }
      map.remove()
      mapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map || sharedZoom === null) return
    map.setView(center, sharedZoom, { animate: false })
  }, [sharedZoom, center])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (tileRef.current) tileRef.current.remove()
    tileRef.current = L.tileLayer(dark ? TILE_DARK : TILE_LIGHT, {
      attribution: ATTR,
      maxZoom: TILE_MAX_ZOOM,
    }).addTo(map)
  }, [dark])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const redraw = () => {
      if (layerRef.current) layerRef.current.remove()
      const features = buildRibbonFeatures(crossings, BT_CROSSING_PATHS, volumes, maxVol, map.getZoom(), refLat, paneBuildOpts)
      layerRef.current = ribbonGeoJSONLayer(features).addTo(map)
    }
    redraw()
    map.on('zoomend', redraw)
    return () => { map.off('zoomend', redraw); if (layerRef.current) layerRef.current.remove() }
  }, [crossings, volumes, maxVol, refLat, sharedZoom, paneBuildOpts])

  return <div ref={containerRef} className="bt-flow-pane" />
}
