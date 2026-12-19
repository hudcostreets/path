import { ToggleButton, ToggleButtonGroup } from "@mui/material"
import ReactJsonView from '@microlink/react-json-view'
import { round } from "@rdub/base/math"
import { useQuery } from "@tanstack/react-query"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { parquetRead } from "hyparquet"
import { bufferFromUrl } from "./parquet-buffer"
import { Data, Layout, Legend } from "plotly.js"
import { useActions } from "use-kbd"
import { Param, useUrlState, codeParam } from "use-prms"
import { jumpToSection } from "use-prms/sections"
import { repelLabels } from "pltly/plotly"
import type { RepelLineObstacle, RepelPoint, RepelRectObstacle } from "pltly/plotly"
import { Plot, blendAvgColor, clean, hovertemplate, hovertemplatePct, isDark, rollingAvg, url, useDark } from "./plot-utils"
import { SECTION_KEY, sectionCode } from "./sections"
import { StationDropdown, StationPageLink } from "./StationDropdown"
import { InfoTip, NoNativeTitles, Tooltip } from "./Tooltip"
import { PLOT_NOTES, PlotNotes, exclNotesParam, fmtRange, noteNum, relevantNotes, useShowNotes, withNotes } from "./annotations"
import { computeBaselines, noteExclusions } from "./baselines"
import { dayTypeColors } from "./day-type-colors"
import { useLegendControls } from "./LegendModeToggle"
import { ModeToggle } from "./ModeToggle"
import { ridesModes, ridesOrderParam } from "./rides-modes"
import { type PlotMode, type SeriesLayout, type SeriesOrder, inOrder, modeParam, resolveMode, seriesLayout } from "./series-order"
import {
  DAY_TYPES,
  DAY_TYPE_LABELS,
  DAY_TYPE_FROM_LABEL,
  dayTypesParam,
  type DayType,
} from "./dayTypes"
import {
  HOB_33,
  HOB_WTC,
  JSQ_33,
  LINE_GROUPS,
  NJ_STATIONS,
  NWK_WTC,
  NY_STATIONS,
  REGION_GROUPS,
  STATIONS,
  STATION_ABBREVS,
  STATION_COLORS,
  STATION_FROM_DISPLAY,
  displayName,
  stationPath,
} from "./stations"

export type Metric = "avg" | "total" | "pct2019"
type GroupBy = "daytype" | "station"
export type TimeRange = "all" | "recent"
const metricParam = codeParam<Metric>("avg", { avg: "a", total: "t", pct2019: "p" })
const groupByParam = codeParam<GroupBy>("station", { daytype: "d", station: "s" })
const timeRangeParam = codeParam<TimeRange>("all", { all: "a", recent: "p" })

type Preset = { label: string, metric: Metric, groupBy: GroupBy }
const PRESETS: Preset[] = [
  { label: "recovery by day type", metric: "pct2019", groupBy: "daytype" },
  { label: "monthly totals by station", metric: "total", groupBy: "station" },
  { label: "avg daily by day type", metric: "avg", groupBy: "daytype" },
]

const baselineYearsParam: Param<number> = {
  encode(n: number): string | undefined {
    return n === 3 ? undefined : String(n)
  },
  decode(encoded: string | undefined): number {
    if (encoded === undefined) return 3
    const n = parseInt(encoded)
    return isNaN(n) || n < 1 || n > 8 ? 3 : n
  },
}

export type StationData = {
  months: Date[]
  avg_weekday: number[]
  avg_weekend: number[]
  avg_holiday: number[]
  total_weekday: number[]
  total_weekend: number[]
  total_holiday: number[]
}

// Per-station baselines: baselines[col][calMonth] = average value over baseline years
export type StationBaseline = Record<MetricDayTypeCol, number[]>

export type ProcessedData = {
  stations: Map<string, StationData>
  aggregate: StationData
  firstPostBaselineIdx: number
}

type RawRow = {
  month: string
  station: string
  avg_weekday: number
  avg_weekend: number
  avg_holiday: number
  total_weekday: number
  total_weekend: number
  total_holiday: number
}

/** The hourly plot, by direction (`?hg=r`), keeping the rest of the current view. */
function hourlyByDirectionHref(): string {
  const sp = new URLSearchParams(window.location.search)
  sp.set('hg', 'r')
  sp.set(SECTION_KEY, sectionCode('hourly'))
  return `?${sp}`
}

function processData(rows: RawRow[]): ProcessedData {
  const stationMap = new Map<string, {
    months: string[]
    avg_weekday: number[], avg_weekend: number[], avg_holiday: number[]
    total_weekday: number[], total_weekend: number[], total_holiday: number[]
  }>()
  for (const row of rows) {
    let entry = stationMap.get(row.station)
    if (!entry) {
      entry = {
        months: [],
        avg_weekday: [], avg_weekend: [], avg_holiday: [],
        total_weekday: [], total_weekend: [], total_holiday: [],
      }
      stationMap.set(row.station, entry)
    }
    entry.months.push(row.month)
    entry.avg_weekday.push(row.avg_weekday)
    entry.avg_weekend.push(row.avg_weekend)
    entry.avg_holiday.push(row.avg_holiday)
    entry.total_weekday.push(row.total_weekday)
    entry.total_weekend.push(row.total_weekend)
    entry.total_holiday.push(row.total_holiday)
  }

  // Build aggregate by summing across stations per month
  const monthOrder: string[] = []
  const monthSums = new Map<string, {
    avg_weekday: number, avg_weekend: number, avg_holiday: number,
    total_weekday: number, total_weekend: number, total_holiday: number,
  }>()
  for (const row of rows) {
    let sums = monthSums.get(row.month)
    if (!sums) {
      sums = {
        avg_weekday: 0, avg_weekend: 0, avg_holiday: 0,
        total_weekday: 0, total_weekend: 0, total_holiday: 0,
      }
      monthSums.set(row.month, sums)
      monthOrder.push(row.month)
    }
    sums.avg_weekday += row.avg_weekday
    sums.avg_weekend += row.avg_weekend
    sums.avg_holiday += row.avg_holiday
    sums.total_weekday += row.total_weekday
    sums.total_weekend += row.total_weekend
    sums.total_holiday += row.total_holiday
  }

  const aggData: Omit<StationData, 'months'> & { months: Date[] } = {
    months: [],
    avg_weekday: [], avg_weekend: [], avg_holiday: [],
    total_weekday: [], total_weekend: [], total_holiday: [],
  }

  const parseMonth = (m: string): Date => {
    const [yr, mo] = /^(\d{4})-(\d{2})$/.exec(m)!.slice(1, 3).map(i => parseInt(i))
    return new Date(yr, mo - 1, 1)
  }

  for (const m of monthOrder) {
    const sums = monthSums.get(m)!
    aggData.months.push(parseMonth(m))
    aggData.avg_weekday.push(sums.avg_weekday)
    aggData.avg_weekend.push(sums.avg_weekend)
    aggData.avg_holiday.push(sums.avg_holiday)
    aggData.total_weekday.push(sums.total_weekday)
    aggData.total_weekend.push(sums.total_weekend)
    aggData.total_holiday.push(sums.total_holiday)
  }

  const stations = new Map<string, StationData>()
  for (const [name, data] of stationMap) {
    stations.set(name, {
      months: data.months.map(parseMonth),
      avg_weekday: data.avg_weekday,
      avg_weekend: data.avg_weekend,
      avg_holiday: data.avg_holiday,
      total_weekday: data.total_weekday,
      total_weekend: data.total_weekend,
      total_holiday: data.total_holiday,
    })
  }

  // Find first post-baseline month index (Jan 2020)
  const firstPostBaselineIdx = aggData.months.findIndex(m => m.getFullYear() >= 2020)

  return {
    stations,
    aggregate: aggData,
    firstPostBaselineIdx,
  }
}

/** Compute padded date-string ranges from the last month in the data */
export function dataRanges(months: Date[]): { allTimeRange: [string, string], recentRange: [string, string] } {
  const last = months[months.length - 1]
  const endDate = new Date(last.getFullYear(), last.getMonth() + 1, 17)
  const end = endDate.toISOString().slice(0, 10)
  return {
    allTimeRange: ['2011-12-17', end],
    recentRange: ['2019-12-17', end],
  }
}

const NUM_STATIONS = STATIONS.length

export function stationSubtitle(stations: string[]): string {
  if (stations.length === 0 || stations.length >= NUM_STATIONS) return ""
  if (stations.length === 1) return stations[0]
  return stations.map(s => STATION_ABBREVS[s] ?? s).join(", ")
}

export type MetricDayTypeCol = `${"avg" | "total"}_${DayType}`

export function colName(metric: "avg" | "total", dayType: string): MetricDayTypeCol {
  return `${metric}_${dayType}` as MetricDayTypeCol
}

export function sumAcrossDayTypes(
  sd: StationData,
  metric: "avg" | "total",
  dayTypes: string[],
  idx: number,
): number {
  let sum = 0
  for (const dt of dayTypes) {
    sum += sd[colName(metric, dt)][idx]
  }
  return sum
}

/** `?rm` and `?ro`, as the page holds them. */
export interface RidesView {
  mode?: PlotMode | null
  order?: SeriesOrder | null
}

/** A built plot: its traces and layout, and the mode and legend order they resolved to. */
export interface RidesPlotSpec {
  data: Data[]
  layout: Partial<Layout>
  mode: PlotMode
  display: string[]
}

type RidesSeries = { name: string, color: string, x: Date[], y: (number | null)[], visible: boolean }

/** `series`' mode and order (`seriesLayout`), ranking each series' values within `range` (the shown x range). Lines
 *  rank by their last value, where they end at the right edge. */
function ridesLayout(series: RidesSeries[], { modes, kind, view, range }: {
  modes: PlotMode[]
  kind: "s" | "d"
  view: RidesView
  range: [string, string] | null
}): SeriesLayout<RidesSeries> {
  const [lo, hi] = range ? range.map(d => new Date(d).getTime()) : [-Infinity, Infinity]
  const ranked = series.map(({ name, x, y }) => ({ name, y: y.filter((_, i) => x[i].getTime() >= lo && x[i].getTime() <= hi) }))
  const sl = seriesLayout(ranked, { modes, mode: view.mode, kind, order: view.order, rank: "last" })
  return { ...sl, traces: inOrder(series, sl.traces.map(t => t.name)) }
}

/** Bars (stacked by the layout's `barmode`) or lines, in trace order. `yearNum` fades other years' bars. */
function seriesTraces(series: RidesSeries[], mode: PlotMode, { hovertemplate, yearNum = null }: { hovertemplate: string, yearNum?: number | null }): Data[] {
  return series.map(({ name, color, x, y, visible }) => {
    const shown = visible ? true : 'legendonly' as any
    if (mode === "lines") return { name, x, y, type: "scatter", mode: "lines", line: { color }, hovertemplate, visible: shown } as Data
    const opacity = yearNum ? x.map(m => m.getFullYear() === yearNum ? 1 : 0.15) : undefined
    return { name, x, y, type: "bar", marker: { color, ...(opacity ? { opacity } : {}) }, hovertemplate, visible: shown } as Data
  })
}

/** The 12-month rolling average of a stack's total, over the bars. */
function avgTrace(months: Date[], totals: number[]): Data {
  return {
    name: "12mo avg",
    x: months,
    y: rollingAvg(totals, 12),
    type: "scatter",
    mode: "lines",
    line: { color: isDark() ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.7)", width: 4 },
    hovertemplate,
    showlegend: false,
    connectgaps: false,
  }
}

const PLOT_HEIGHT = 450
const NARROW_MARGIN = { t: 0, r: 0, b: 50, l: 30 }
const WIDE_MARGIN = { t: 0, r: 0, b: 40, l: 40 }

/** Build repel-aware annotations for line-chart endpoints.
 *  Uses pltly's repel solver with trace line obstacles. */
function endpointAnnotations(
  traces: { label: string, x: Date[], y: number[] }[],
  formatY: (v: number) => string,
  xRange: [number, number],
  legendRect?: RepelRectObstacle,
): Partial<import("plotly.js").Annotations>[] {
  if (traces.length < 2) return []
  const n = traces[0].x.length
  if (n < 2) return []
  const lastMonth = traces[0].x[n - 1]
  let lastMoStr = lastMonth.toLocaleDateString('en-US', { month: 'short', year: '2-digit' })
  lastMoStr = `${lastMoStr.substring(0, lastMoStr.length - 2)}'${lastMoStr.substring(lastMoStr.length - 2)}`

  const points: RepelPoint[] = traces.map(t => ({
    x: t.x[n - 1].getTime(),
    y: t.y[n - 1],
    markerSize: 6,
    text: `${lastMoStr}<br>${formatY(t.y[n - 1])}`,
  }))

  // Line obstacles: last ~8 segments of each trace
  const segStart = Math.max(0, n - 9)
  const lineObstacles: RepelLineObstacle[] = []
  for (const t of traces) {
    for (let i = segStart; i < n - 1; i++) {
      lineObstacles.push({
        x0: t.x[i].getTime(),
        y0: t.y[i],
        x1: t.x[i + 1].getTime(),
        y1: t.y[i + 1],
        buffer: 16,
      })
    }
  }

  // Compute y-range from the visible trace data
  const allY = traces.flatMap(t => t.y.filter(v => v != null && isFinite(v)))
  const yMin = Math.min(...allY)
  const yMax = Math.max(...allY)
  const yPad = (yMax - yMin) * 0.15
  const yRange: [number, number] = [yMin - yPad, yMax + yPad]

  const narrow = typeof window !== 'undefined' && window.innerWidth < 600
  const plotWidth = typeof window !== 'undefined' ? Math.min(window.innerWidth, 1200) : 1000
  const margin = narrow ? NARROW_MARGIN : WIDE_MARGIN

  const rectObstacles: RepelRectObstacle[] = legendRect ? [legendRect] : []

  const { annotations } = repelLabels(points, {
    plotWidth,
    plotHeight: PLOT_HEIGHT,
    xRange,
    yRange,
    margin,
    fontSize: 12,
    standoff: 6,
    textColor: isDark() ? '#e4e4e4' : '#333',
    connectors: { color: '#888', width: 1 },
    lineObstacles,
    rectObstacles,
    distanceFactors: [1, 1.5, 2, 2.8, 4],
    numCandidates: 24,
  })
  return annotations
}

function buildByStation(
  processed: ProcessedData,
  baselines: Map<string, StationBaseline>,
  metric: Metric,
  dayTypes: string[],
  selectedStations: string[],
  timeRange: TimeRange,
  activeYear: string | null,
  view: RidesView = {},
): RidesPlotSpec {
  const { stations, aggregate, firstPostBaselineIdx } = processed
  const { months } = aggregate
  const activeStns = selectedStations.length > 0 ? selectedStations : [...STATIONS] as string[]
  // Every station draws, so the legend stays a discovery surface; stations outside the filter are `legendonly`
  // (matches pltly's solo behavior).
  const activeSet = new Set(activeStns)
  const isRecent = timeRange === "recent"
  const modes = ridesModes("station", metric)

  if (metric === "pct2019") {
    const vs2019Months = months.slice(firstPostBaselineIdx)
    const series: RidesSeries[] = (STATIONS as readonly string[]).flatMap(station => {
      const sd = stations.get(station)
      const bl = baselines.get(station)
      if (!sd || !bl) return []
      const y = vs2019Months.map((m, i) => {
        const cur = sumAcrossDayTypes(sd, "total", dayTypes, firstPostBaselineIdx + i)
        let base = 0
        for (const dt of dayTypes) base += bl[colName("total", dt)][m.getMonth()]
        return base > 0 ? cur / base : null
      })
      return [{ name: displayName(station), color: STATION_COLORS[station], x: vs2019Months, y, visible: activeSet.has(station) }]
    })
    const sl = ridesLayout(series, { modes, kind: "s", view, range: null })
    return {
      mode: sl.mode,
      display: sl.display,
      data: seriesTraces(sl.traces, sl.mode, { hovertemplate: hovertemplatePct }),
      layout: {
        xaxis: {
          dtick: window.innerWidth < 600 ? "M6" : "M3",
          tickformat: "%b '%y",
          tickangle: -45,
          range: [vs2019Months[0], vs2019Months[vs2019Months.length - 1]],
        },
        yaxis: {
          tickformat: ',.0%',
        },
        shapes: [{
          type: 'line' as const,
          xref: 'paper' as const,
          x0: 0, y0: 1, x1: 1, y1: 1,
          line: { color: '#777', width: 1 },
        }],
        legend: { traceorder: sl.legend } as Partial<Legend>,
      },
    }
  }

  // Avg/day or total, per station.
  const series: RidesSeries[] = (STATIONS as readonly string[]).flatMap(station => {
    const sd = stations.get(station)
    if (!sd) return []
    const y = sd.months.map((_, i) => sumAcrossDayTypes(sd, metric, dayTypes, i))
    return [{ name: displayName(station), color: STATION_COLORS[station], x: sd.months, y, visible: activeSet.has(station) }]
  })
  const { allTimeRange, recentRange } = dataRanges(months)
  const range = isRecent ? recentRange : allTimeRange
  const sl = ridesLayout(series, { modes, kind: "s", view, range })
  const stack = sl.mode === "stack"
  const data = seriesTraces(sl.traces, sl.mode, { hovertemplate, yearNum: activeYear ? parseInt(activeYear) : null })
  if (stack) {
    data.push(avgTrace(months, months.map((_, i) => {
      let sum = 0
      for (const s of activeStns) {
        const sd = stations.get(s)
        if (sd) sum += sumAcrossDayTypes(sd, metric, dayTypes, i)
      }
      return sum
    })))
  }
  return {
    mode: sl.mode,
    display: sl.display,
    data,
    layout: {
      ...(stack ? { barmode: "relative" as const } : {}),
      xaxis: {
        range,
        dtick: isRecent ? "M3" : "M12",
        tickformat: isRecent ? "%b '%y" : "'%y",
        hoverformat: "%b '%y",
        tickangle: -45,
      },
      yaxis: {
        hoverformat: ",.0f",
        rangemode: 'tozero' as const,
      },
      legend: { entrywidth: 100, traceorder: sl.legend } as Partial<Legend>,
    },
  }
}

export function buildByDayType(
  processed: ProcessedData,
  baselines: Map<string, StationBaseline>,
  metric: Metric,
  dayTypes: string[],
  selectedStations: string[],
  timeRange: TimeRange,
  activeYear: string | null,
  view: RidesView = {},
): RidesPlotSpec {
  const { stations, aggregate, firstPostBaselineIdx } = processed
  const { months } = aggregate
  const activeStns = selectedStations.length > 0 ? selectedStations : [...STATIONS] as string[]
  const isRecent = timeRange === "recent"
  const baseMetric: "avg" | "total" = metric === "pct2019" ? "avg" : metric
  const modes = ridesModes("daytype", metric)
  const colors = dayTypeColors(isDark())

  // Aggregate across selected stations for each day type
  function sumForDayType(dayType: string, idx: number): number {
    let sum = 0
    for (const s of activeStns) {
      const sd = stations.get(s)
      if (sd) sum += sd[colName(baseMetric, dayType)][idx]
    }
    return sum
  }

  // Aggregate baseline across selected stations for a day type + calendar month
  function baselineForDayType(dayType: string, calMonth: number): number {
    let sum = 0
    for (const s of activeStns) {
      const bl = baselines.get(s)
      if (bl) sum += bl[colName(baseMetric, dayType)][calMonth]
    }
    return sum
  }

  /** Labels at the lines' right ends, where there are two or more. */
  const endLabels = (series: RidesSeries[], fmt: (v: number) => string, xRange: [number, number]) =>
    series.length >= 2
      ? endpointAnnotations(series.map(({ name, x, y }) => ({ label: name, x, y: y as number[] })), fmt, xRange)
      : []

  if (metric === "pct2019") {
    const vs2019Months = months.slice(firstPostBaselineIdx)
    const series: RidesSeries[] = dayTypes.map(dt => ({
      name: DAY_TYPE_LABELS[dt],
      color: colors[dt],
      x: vs2019Months,
      y: vs2019Months.map((m, i) => {
        const base = baselineForDayType(dt, m.getMonth())
        return base > 0 ? sumForDayType(dt, firstPostBaselineIdx + i) / base : 0
      }),
      visible: true,
    }))
    const sl = ridesLayout(series, { modes, kind: "d", view, range: null })
    const pctXRange: [number, number] = [vs2019Months[0].getTime(), vs2019Months[vs2019Months.length - 1].getTime()]
    return {
      mode: sl.mode,
      display: sl.display,
      data: seriesTraces(sl.traces, sl.mode, { hovertemplate: hovertemplatePct }),
      layout: {
        xaxis: {
          dtick: window.innerWidth < 600 ? "M6" : "M3",
          tickformat: "%b '%y",
          tickangle: -45,
          range: [vs2019Months[0], vs2019Months[vs2019Months.length - 1]],
        },
        yaxis: {
          tickformat: ',.0%',
        },
        legend: {
          yanchor: "bottom" as const, y: 0.03,
          xanchor: "right" as const, x: 0.99,
          traceorder: sl.legend,
        },
        annotations: endLabels(series, v => `${round(v * 1000) / 10}%`, pctXRange),
        shapes: [{
          type: 'line' as const,
          xref: 'paper' as const,
          x0: 0, y0: 1, x1: 1, y1: 1,
          line: { color: '#777', width: 1 },
        }],
      },
    }
  }

  // Avg/day or total, per day type.
  const series: RidesSeries[] = dayTypes.map(dt => ({
    name: DAY_TYPE_LABELS[dt],
    color: colors[dt],
    x: months,
    y: months.map((_, i) => sumForDayType(dt, i)),
    visible: true,
  }))
  const { allTimeRange, recentRange } = dataRanges(months)
  const range = isRecent ? recentRange : allTimeRange
  const sl = ridesLayout(series, { modes, kind: "d", view, range })
  const axes = {
    xaxis: {
      dtick: isRecent ? "M3" : "M12",
      tickformat: isRecent ? "%b '%y" : "'%y",
      hoverformat: "%b '%y",
      tickangle: -45,
    },
    yaxis: {
      hoverformat: ",.0f",
      rangemode: 'tozero' as const,
    },
  }

  if (sl.mode === "stack") {
    const data = seriesTraces(sl.traces, sl.mode, { hovertemplate, yearNum: activeYear ? parseInt(activeYear) : null })
    data.push(avgTrace(months, months.map((_, i) => dayTypes.reduce((sum, dt) => sum + sumForDayType(dt, i), 0))))
    return {
      mode: sl.mode,
      display: sl.display,
      data,
      layout: {
        ...axes,
        barmode: "relative",
        xaxis: { ...axes.xaxis, range },
        legend: { traceorder: sl.legend } as Partial<Legend>,
      },
    }
  }

  const xRange: [number, number] = [new Date(range[0]).getTime(), new Date(range[1]).getTime()]
  return {
    mode: sl.mode,
    display: sl.display,
    data: seriesTraces(sl.traces, sl.mode, { hovertemplate }),
    layout: {
      ...axes,
      xaxis: { ...axes.xaxis, ...(isRecent ? { range: recentRange } : {}) },
      legend: {
        yanchor: "top" as const, y: 0.99,
        xanchor: "right" as const, x: 0.99,
        traceorder: sl.legend,
      },
      annotations: endLabels(series, v => round(v).toLocaleString(), xRange),
    },
  }
}

/** Monthly per-station ridership (`all.pqt`), processed into per-station
 *  series + a system aggregate. Shared react-query cache key, so the homepage
 *  and per-station pages only fetch/parse once per session. */
export function useRidesData() {
  return useQuery({
    queryKey: ['rides', url],
    refetchOnWindowFocus: false,
    refetchInterval: false,
    queryFn: async () => {
      const file = await bufferFromUrl(url)
      const raw: Record<string, unknown>[] = []
      await parquetRead({
        file,
        columns: ['month', 'station', 'avg weekday', 'avg weekend', 'avg holiday', 'total weekday', 'total weekend', 'total holiday'],
        rowFormat: 'object',
        onComplete: data => raw.push(...data),
      })
      const rows: RawRow[] = raw
        .map(r => ({
          month: r['month'] as string,
          station: r['station'] as string,
          avg_weekday: (r['avg weekday'] as number) || 0,
          avg_weekend: (r['avg weekend'] as number) || 0,
          avg_holiday: (r['avg holiday'] as number) || 0,
          total_weekday: (r['total weekday'] as number) || 0,
          total_weekend: (r['total weekend'] as number) || 0,
          total_holiday: (r['total holiday'] as number) || 0,
        }))
        .sort((a, b) => a.month.localeCompare(b.month) || a.station.localeCompare(b.station))
      return processData(rows)
    },
  })
}

export default function RidesPlot({ activeStations, onActiveStationsChange, activeDayTypes, onActiveDayTypesChange, onMetricChange, activeYear, onActiveStationChange, externalActiveStation }: {
  /** Page-level station filter. Empty/full = all stations; non-empty subset
   *  narrows the chart. Single-element subset is the "pin" state. */
  activeStations: string[]
  onActiveStationsChange: (stations: string[]) => void
  activeDayTypes: string[]
  onActiveDayTypesChange: (dayTypes: string[]) => void
  onMetricChange?: (metric: Metric) => void
  activeYear?: string | null
  /** Fires when local hover/pin active trace changes (full station name). */
  onActiveStationChange?: (station: string | null) => void
  /** Cross-plot active signal: fills in the visual brush when there's no
   *  local hover/pin (for bidirectional hover brushing). */
  externalActiveStation?: string | null
}) {
  // Subscribe to theme so the component re-renders (and `plotProps` rebuilds) on changes; helpers below call
  // `isDark()` to read the current value.
  const dark = useDark()
  const [metric, setMetric] = useUrlState<Metric>("m", metricParam)
  const [groupBy, setGroupBy] = useUrlState<GroupBy>("g", groupByParam)
  const [timeRange, setTimeRange] = useUrlState<TimeRange>("t", timeRangeParam)
  // Mode (stacked / lines) and series order (`specs/plot-modes.md`).
  const [modeReq, setModeReq] = useUrlState<PlotMode | null>("rm", modeParam)
  const [order, setOrder] = useUrlState<SeriesOrder | null>("ro", ridesOrderParam)
  const modes = useMemo(() => ridesModes(groupBy, metric), [groupBy, metric])
  // The view's default mode is stored as absent; a mode the view doesn't allow is ignored.
  const setMode = useCallback(
    (m: PlotMode) => { if (modes.includes(m)) setModeReq(m === modes[0] ? null : m) },
    [setModeReq, modes],
  )
  // Treat empty `activeStations` as "all" for the chart's aggregation purposes
  // (the URL param uses empty-set explicitly but UI-wise it reads as "no
  // filter"). Same for day-types.
  const selectedStations = activeStations.length > 0 ? activeStations : [...STATIONS] as string[]
  const selectedDayTypes = activeDayTypes
  const setSelectedStations = onActiveStationsChange
  const setSelectedDayTypes = onActiveDayTypesChange
  const [baselineYears, setBaselineYears] = useUrlState<number>("b", baselineYearsParam)
  const [exclNotes, setExclNotes] = useUrlState<string[]>("x", exclNotesParam)
  const exclusions = useMemo(
    () => noteExclusions(PLOT_NOTES.filter(n => exclNotes.includes(n.code))),
    [exclNotes],
  )
  /** Notes overlapping the baseline window, for the selected stations / day types */
  const baselineNotes = useMemo(
    () => relevantNotes(selectedStations, selectedDayTypes, [new Date(2019 - baselineYears + 1, 0, 1), new Date(2019, 11, 1)]),
    [selectedStations, selectedDayTypes, baselineYears],
  )
  // Force time range to recent when pct2019
  const effectiveTimeRange = metric === "pct2019" ? "recent" : timeRange

  const selectGroup = useCallback((group: readonly string[]) => {
    setSelectedStations([...group])
  }, [setSelectedStations])

  useActions({
    'rides:lines': { label: 'Lines', group: 'Controls', keywords: ['mode', 'rides'], defaultBindings: ['r l'], handler: () => setMode("lines") },
    'rides:stack': { label: 'Stacked bars', group: 'Controls', keywords: ['mode', 'rides'], defaultBindings: ['r k'], handler: () => setMode("stack") },
    'rides:order-reset': { label: 'Default series order', group: 'Controls', keywords: ['legend', 'sort', 'reorder', 'rides'], handler: () => setOrder(null) },
    'stations:all': {
      label: 'All stations',
      group: 'Stations',
      defaultBindings: ['s a'],
      handler: () => setSelectedStations([...STATIONS]),
    },
    'stations:none': {
      label: 'No stations (aggregate)',
      group: 'Stations',
      defaultBindings: ['s 0'],
      handler: () => setSelectedStations([]),
    },
    'stations:ny': {
      label: 'New York stations',
      group: 'Stations',
      keywords: ['manhattan'],
      defaultBindings: ['s y'],
      handler: () => selectGroup(NY_STATIONS),
    },
    'stations:nj': {
      label: 'New Jersey stations',
      group: 'Stations',
      keywords: ['jersey city', 'hoboken', 'newark'],
      defaultBindings: ['s j'],
      handler: () => selectGroup(NJ_STATIONS),
    },
    'stations:nwk-wtc': {
      label: 'NWK\u2013WTC line',
      group: 'Stations',
      keywords: ['newark', 'world trade center'],
      defaultBindings: ['s n'],
      handler: () => selectGroup(NWK_WTC),
    },
    'stations:jsq-33': {
      label: 'JSQ\u201333 line',
      group: 'Stations',
      keywords: ['journal square', '33rd'],
      defaultBindings: ['s q'],
      handler: () => selectGroup(JSQ_33),
    },
    'stations:hob-33': {
      label: 'HOB\u201333 line',
      group: 'Stations',
      keywords: ['hoboken', '33rd'],
      defaultBindings: ['s h'],
      handler: () => selectGroup(HOB_33),
    },
    'stations:hob-wtc': {
      label: 'HOB\u2013WTC line',
      group: 'Stations',
      keywords: ['hoboken', 'world trade center'],
      defaultBindings: ['s w'],
      handler: () => selectGroup(HOB_WTC),
    },
    'metric:avg': {
      label: 'Avg/day metric',
      group: 'Controls',
      defaultBindings: ['m a'],
      handler: () => setMetric("avg"),
    },
    'metric:total': {
      label: 'Total metric',
      group: 'Controls',
      defaultBindings: ['m t'],
      handler: () => setMetric("total"),
    },
    'metric:pct2019': {
      label: '% of 2019 metric',
      group: 'Controls',
      defaultBindings: ['m p'],
      handler: () => setMetric("pct2019"),
    },
    'groupby:daytype': {
      label: 'Group by day type',
      group: 'Controls',
      defaultBindings: ['g d'],
      handler: () => setGroupBy("daytype"),
    },
    'groupby:station': {
      label: 'Group by station',
      group: 'Controls',
      defaultBindings: ['g s'],
      handler: () => setGroupBy("station"),
    },
    'time:all': {
      label: 'All time',
      group: 'Controls',
      defaultBindings: ['t a'],
      handler: () => setTimeRange("all"),
    },
    'time:recent': {
      label: '2020\u2013Present',
      group: 'Controls',
      defaultBindings: ['t r'],
      handler: () => setTimeRange("recent"),
    },
  })

  const { data: processed, isError, error } = useRidesData()

  // Legend hover/pin → brush plot2 to the matching dimension.
  const [activeTraceName, setActiveTraceName] = useState<string | null>(null)

  const brushedStations = useMemo(() => {
    if (activeTraceName && groupBy === "station") {
      const full = STATION_FROM_DISPLAY[activeTraceName]
      if (full) return [full]
    }
    // Cross-plot active brush: if another plot is hovering a station, show it
    // in our subtitle too (matches pltly's visual fade via externalActiveTrace).
    if (externalActiveStation && groupBy === "station") return [externalActiveStation]
    return selectedStations
  }, [activeTraceName, externalActiveStation, groupBy, selectedStations])

  const brushedDayTypes = useMemo(() => {
    if (activeTraceName && groupBy === "daytype") {
      const dt = DAY_TYPE_FROM_LABEL[activeTraceName]
      if (dt) return [dt]
    }
    return selectedDayTypes
  }, [activeTraceName, groupBy, selectedDayTypes])

  useEffect(() => {
    onMetricChange?.(metric)
  }, [metric, onMetricChange])

  // Subtitle: badge-style facets with individual × clear buttons.
  // Station badge reflects brushedStations (picker ∪ active legend trace), so
  // hovering/pinning a LI shows that station in the badge.
  const subtitle = useMemo(() => {
    const badges: React.ReactNode[] = []
    const stSub = stationSubtitle(brushedStations)
    if (stSub) {
      badges.push(
        <span key="stations" className="filter-badge">
          {stSub}
          <span className="clear-filter" onClick={() => setSelectedStations([...STATIONS])}>&times;</span>
        </span>
      )
    }
    if (selectedDayTypes.length < DAY_TYPES.length && selectedDayTypes.length > 0) {
      const dtText = selectedDayTypes.map(dt => DAY_TYPE_LABELS[dt] ?? dt).join(", ")
      badges.push(
        <span key="daytypes" className="filter-badge">
          {dtText}
          <span className="clear-filter" onClick={() => setSelectedDayTypes([...DAY_TYPES] as string[])}>&times;</span>
        </span>
      )
    }
    // Pinned (single-station filter) → link to that station's page. Only on
    // pin, not hover, so the link doesn't vanish as the cursor moves to it.
    const pinnedPath = activeStations.length === 1 ? stationPath(activeStations[0]) : undefined
    if (pinnedPath) {
      badges.push(<StationPageLink key="station-page" to={pinnedPath} station={activeStations[0]} />)
    }
    if (badges.length === 0) return ""
    return <>{badges}</>
  }, [brushedStations, activeStations, selectedDayTypes, setSelectedStations, setSelectedDayTypes])

  const baselines = useMemo(
    () => processed ? computeBaselines(processed.stations, baselineYears, exclusions) : new Map<string, StationBaseline>(),
    [processed, baselineYears, exclusions],
  )

  const [showNotes, setShowNotes] = useShowNotes()
  const notes = useMemo(() => {
    if (!processed || !showNotes) return []
    const { months } = processed.aggregate
    const range: [Date, Date] | undefined = effectiveTimeRange === "recent"
      ? [new Date(2020, 0, 1), months[months.length - 1]]
      : undefined
    return relevantNotes(selectedStations, selectedDayTypes, range)
  }, [processed, showNotes, effectiveTimeRange, selectedStations, selectedDayTypes])

  const built = useMemo(() => {
    if (!processed) return null
    const view = { mode: modeReq, order }
    return groupBy === "station"
      ? buildByStation(processed, baselines, metric, selectedDayTypes, selectedStations, effectiveTimeRange, activeYear ?? null, view)
      : buildByDayType(processed, baselines, metric, selectedDayTypes, selectedStations, effectiveTimeRange, activeYear ?? null, view)
  }, [processed, baselines, metric, groupBy, selectedDayTypes, selectedStations, effectiveTimeRange, activeYear, modeReq, order, dark])
  const plotProps = useMemo(
    () => built ? { data: built.data, layout: withNotes(built.layout, notes) } : {},
    [built, notes],
  )
  const mode = built?.mode ?? resolveMode(modeReq, modes)
  const legendControls = useLegendControls([
    modes.length > 1 && <ModeToggle key="mode" modes={modes} value={mode} onChange={setMode} />,
  ])

  const title = useMemo(() => {
    const metricLabel = metric === "avg"
      ? "Avg PATH rides per day"
      : metric === "total"
        ? "Monthly PATH ridership"
        : `PATH ridership (% of ${baselineYears === 1 ? '2019' : `${2019 - baselineYears + 1}–19`} avg)`
    const groupLabel = groupBy === "station" ? "by station" : "by day type"
    return `${metricLabel} ${groupLabel}`
  }, [metric, groupBy, baselineYears])

  // Pin = `activeStations.length === 1`. Map full station name → pltly's
  // trace display name (e.g. "Christopher Street" → "Christopher St").
  const soloTraceName = useMemo(() => {
    if (groupBy !== "station") return null
    if (activeStations.length !== 1) return null
    return displayName(activeStations[0])
  }, [activeStations, groupBy])

  const handleSoloTraceChange = useCallback((name: string | null) => {
    if (groupBy !== "station") return
    if (!name) { onActiveStationsChange([...STATIONS]); return }
    const station = STATION_FROM_DISPLAY[name]
    if (station) onActiveStationsChange([station])
  }, [onActiveStationsChange, groupBy])

  // External active-trace (from another plot's local hover/pin). Map full
  // station name → pltly display name.
  const externalActiveTrace = useMemo(() => {
    if (externalActiveStation === undefined || externalActiveStation === null) return undefined
    if (groupBy !== "station") return undefined
    return displayName(externalActiveStation)
  }, [externalActiveStation, groupBy])

  // Emit local active station (hover+pin) for cross-plot propagation.
  useEffect(() => {
    if (!onActiveStationChange) return
    if (!activeTraceName || groupBy !== "station") { onActiveStationChange(null); return }
    onActiveStationChange(STATION_FROM_DISPLAY[activeTraceName] ?? null)
  }, [activeTraceName, groupBy, onActiveStationChange])

  return (
    <div className="plot-container">
      {isError ? <div className="error">Error: {error?.toString()}</div> : null}
      <Plot
        key={`${groupBy}-${metric}`}
        id="rides"
        title={title}
        subtitle={subtitle}
        onActiveTraceChange={setActiveTraceName}
        soloTrace={soloTraceName}
        onSoloTraceChange={handleSoloTraceChange}
        externalActiveTrace={externalActiveTrace}
        legendRow={legendControls.legendRow}
        {...plotProps}
      />
      {!clean && <>
        <div className="plot-toggles" data-pltly-keep-pin>
          <ToggleButtonGroup
            value={metric}
            exclusive
            size="small"
            onChange={(_, v) => { if (v) setMetric(v) }}
          >
            <ToggleButton value="avg">Avg/Day</ToggleButton>
            <ToggleButton value="total">Total</ToggleButton>
            <ToggleButton value="pct2019">Recovery</ToggleButton>
          </ToggleButtonGroup>
          <ToggleButtonGroup
            value={groupBy}
            exclusive
            size="small"
            onChange={(_, v) => { if (v) setGroupBy(v) }}
          >
            <ToggleButton value="daytype">By Day Type</ToggleButton>
            <ToggleButton value="station">By Station</ToggleButton>
          </ToggleButtonGroup>
          {legendControls.inRow}
          {metric !== "pct2019" && (
            <ToggleButtonGroup
              value={effectiveTimeRange}
              exclusive
              size="small"
              onChange={(_, v) => { if (v) setTimeRange(v) }}
            >
              <ToggleButton value="all">All Time</ToggleButton>
              <ToggleButton value="recent">2020–Present</ToggleButton>
            </ToggleButtonGroup>
          )}

          <StationDropdown
            stations={[...DAY_TYPES] as string[]}
            colors={dayTypeColors(dark)}
            selected={selectedDayTypes}
            onChange={setSelectedDayTypes}
            label="Day Types"
            nameMap={DAY_TYPE_LABELS}
          />
          <StationDropdown
            stations={[...STATIONS]}
            colors={STATION_COLORS}
            selected={selectedStations}
            onChange={setSelectedStations}
            lineGroups={LINE_GROUPS}
            regionGroups={REGION_GROUPS}
            stationHref={stationPath}
          />
          <Tooltip content="Show/hide notes on service disruptions (a)">
            <ToggleButton value="notes" size="small" selected={showNotes} onChange={() => setShowNotes(!showNotes)}>Notes</ToggleButton>
          </Tooltip>
        </div>
        <PlotNotes notes={notes} show={showNotes} />
        {metric === "pct2019" && (
          <div className="plot-toggles baseline-controls" data-pltly-keep-pin style={{ flexWrap: 'wrap', gap: '0.5em', alignItems: 'center' }}>
            <span style={{ fontSize: '0.85em' }}>Baseline:</span>
            <input
              type="number"
              min={1}
              max={8}
              value={baselineYears}
              onChange={e => {
                const n = parseInt(e.target.value)
                if (!isNaN(n) && n >= 1 && n <= 8) setBaselineYears(n)
              }}
              style={{ width: '3em', textAlign: 'center', fontSize: '0.85em' }}
            />
            <span style={{ fontSize: '0.85em' }}>yrs ({baselineYears === 1 ? '2019' : `${2019 - baselineYears + 1}–2019`})</span>
            <InfoTip>Number of pre-COVID years to average for the baseline. More years = smoother baseline, fewer = more sensitive to recent trends.</InfoTip>
            {baselineNotes.length > 0 && <>
              <details className="station-dropdown" style={{ fontSize: '0.85em' }}>
                <summary>{baselineNotes.filter(n => exclNotes.includes(n.code)).length}/{baselineNotes.length} disruptions excluded</summary>
                <div className="station-list">
                  {baselineNotes.map(n => {
                    const active = exclNotes.includes(n.code)
                    return (
                      <label key={n.id} style={{ display: 'flex', alignItems: 'center', gap: '0.3em', padding: '0.2em 0.5em', cursor: 'pointer', fontSize: '0.85rem' }}>
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => setExclNotes(active ? exclNotes.filter(c => c !== n.code) : [...exclNotes, n.code])}
                        />
                        {noteNum(n)}. {n.title} ({fmtRange(n)})
                      </label>
                    )
                  })}
                </div>
              </details>
              <InfoTip>Months affected by service disruptions (see numbered notes) are left out of the baseline, for the stations and day types they affected. If a calendar month has no unaffected baseline-year values, the latest unaffected earlier year is used.</InfoTip>
            </>}
          </div>
        )}
        {metric === "pct2019" && groupBy === "daytype" && <p>Weekend ridership has surpassed pre-COVID levels (2017–2019 avg baseline), though service remains degraded.</p>}
        <div className="plot-presets">
          Try:{" "}
          {PRESETS.map((p, i) => {
            const active = p.metric === metric && p.groupBy === groupBy
            return (
              <span key={p.label}>
                {i > 0 && " · "}
                <a
                  href="#"
                  className={active ? "active" : ""}
                  onClick={e => {
                    e.preventDefault()
                    setMetric(p.metric)
                    setGroupBy(p.groupBy)
                  }}
                >
                  {p.label}
                </a>
              </span>
            )
          })}
          {" · "}
          <a
            href={hourlyByDirectionHref()}
            onClick={e => {
              e.preventDefault()
              const url = new URL(window.location.href)
              url.searchParams.set('hg', 'r')
              window.history.pushState({}, '', url.toString())
              jumpToSection('hourly')
            }}
          >
            hourly: entries vs. exits
          </a>
        </div>
        <hr/>
        <div>
          {processed ?
            <details>
              <summary>Plot data</summary>
              <NoNativeTitles>
                <ReactJsonView
                  src={processed}
                  theme={isDark() ? "monokai" : "rjv-default"}
                  displayDataTypes={false}
                  displayArrayKey={true}
                  name={false}
                  displayObjectSize
                  enableClipboard
                  quotesOnKeys={false}
                />
              </NoNativeTitles>
            </details>
            : null
          }
        </div>
      </>}
    </div>
  )
}
