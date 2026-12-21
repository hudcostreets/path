import { ToggleButton, ToggleButtonGroup } from "@mui/material"
import { useQuery } from "@tanstack/react-query"
import { parquetRead } from "hyparquet"
import { bufferFromUrl } from "./parquet-buffer"
import { compressors } from "./parquet-compressors"
import { useCallback, useMemo, useRef, useState } from "react"
import { useEntriesVsExits, dayCountsInRange } from "./entries-vs-exits-data"
import { Data, Legend } from "plotly.js"
import { resolve as dvcResolve } from 'virtual:dvc-data'
import { codeParam, useUrlState } from "use-prms"
import { useActions } from "use-kbd"
import { type LegendMode, type PlotMode, legendModeParam, modeParam, resolveMode } from "pltly/core"
import { hourTicks } from "pltly/plotly"
import { usePlotAreaWidth } from "pltly/react"
import { LegendModeToggle, useLegendControls } from "./LegendModeToggle"
import { ModeToggle } from "./ModeToggle"
import type { SeriesOrder } from "./series-order"
import { Plot, hovertemplate, useDark } from "./plot-utils"
import { MultiSelect } from "tk-multi-select"
import { keepPinPanel } from "./keep-pin"
import { stationRowLink } from "./StationLinks"
import type { StationGroup } from "./stations"
import { DAY_TYPES, dayTypesLabel } from "./dayTypes"
import { DayTypeDropdown } from "./DayTypeDropdown"
import { STATIONS as CANONICAL_STATIONS, fromShortName, stationPath, toShortName } from "./stations"
import { WEEK_DIVIDERS, WEEK_HOURS, weekTicks } from "./hour-of-week"
import { si } from "./si"
import {
  STATIONS, STATION_COLORS, directionParam, groupByParam, hourlyLayout, hourlyMarks, hourlyModes,
  hourlyOrderParam, hourlyReorder, hourlyRows,
  hourlySeries, hourlyTitle, hourlyX, lastMonthsRange, rangeInData, splitWeekendParam, stationGroupByParam,
  weekendSplittable, xAxisParam, type DayType, type Direction, type GroupBy, type XAxis,
} from "./hourly-view"

const height = 450

/** The plot area's width before the plot first draws: the window's, less typical margins and (when wide) the legend
 *  beside the plot. */
const plotWidthGuess = () => Math.max(0, window.innerWidth - (window.innerWidth < 600 ? 70 : 430))

const resolved = dvcResolve('hourly.pqt')
const hourlyUrl = resolved.startsWith('/') ? `${window.location.origin}${resolved}` : resolved

const NY_STATIONS = ["Christopher St.", "9th Street", "14th Street", "23rd Street", "33rd Street", "WTC"] as const
const NJ_STATIONS = ["Newark", "Harrison", "Journal Square", "Grove Street", "Exchange Place", "Newport", "Hoboken"] as const

const NWK_WTC = ["Newark", "Harrison", "Journal Square", "Grove Street", "Exchange Place", "WTC"] as const
const JSQ_33 = ["Journal Square", "Grove Street", "Newport", "Hoboken", "Christopher St.", "9th Street", "14th Street", "23rd Street", "33rd Street"] as const
const HOB_33 = ["Hoboken", "Christopher St.", "9th Street", "14th Street", "23rd Street", "33rd Street"] as const
const HOB_WTC = ["Hoboken", "Newport", "Exchange Place", "WTC"] as const

const LINE_GROUPS: StationGroup[] = [
  { label: "NWK\u2013WTC", color: "#D93A30", values: NWK_WTC },
  { label: "JSQ\u201333", color: "#F0A81C", values: JSQ_33 },
  { label: "HOB\u201333", color: "#0082C6", values: HOB_33 },
  { label: "HOB\u2013WTC", color: "#00A84F", values: HOB_WTC },
]

const REGION_GROUPS: StationGroup[] = [
  { label: "New York", color: "#aaa", values: NY_STATIONS },
  { label: "New Jersey", color: "#aaa", values: NJ_STATIONS },
]
const STATION_GROUP_SECTIONS = [{ heading: "Lines", groups: LINE_GROUPS }, { heading: "Regions", groups: REGION_GROUPS }]


// Text-label attributes for grouped bars (BY DAY TYPE / BY DIRECTION, two series). Compact
// SI-suffix format (`%{y:.2s}` → "1.2k", "12k") keeps the labels short enough
// to sit above narrow bars without overlapping the neighbour.
const GROUPED_BAR_LABELS = {
  textposition: "outside" as const,
  texttemplate: "%{y:.2s}",
  cliponaxis: false,
  textfont: { size: 9 },
  textangle: 0,
}

// A slot's share of its width that its bars fill (Plotly's default `bargap`: 0.2).
const BAR_SHARE = 0.8
// Bars narrower than this don't get a label each: "1.6k" at `GROUPED_BAR_LABELS`' 9px is 20px wide, and Plotly shrinks
// a label to its bar's width.
const EVERY_BAR_MIN_PX = 16

// Elsewhere (stacked bars, three or more grouped series, the week axis's 72 slots) only each day's peaks and trough
// get a label (`hourlyMarks`, as the OG card), in the `text` of the trace that carries it, so it hides with its trace.
// Not layout annotations: pltly's SOLO re-render leaves `_fullLayout`'s axis `range`s at their defaults (the bars draw
// from `_rl`), and Plotly drops annotations as off-axis against them. `constraintext: "none"` keeps labels legible
// over bars narrower than the text.
const MARK_LABELS = {
  textposition: "outside" as const,
  texttemplate: "%{text}",
  cliponaxis: false,
  constraintext: "none" as const,
  textfont: { size: 10 },
  textangle: 0,
}

// Lines carry the same peak/trough labels, above their points.
/** The hovered / pinned line draws bolder (and over the faded others), as the HIGHLIGHT icon shows it. */
const activeLine = (trace: Data) => (trace as { type?: string }).type === "scatter" ? { line: { width: 3.5 }, zorder: 2 } : null

const LINE_MARK_LABELS = {
  textposition: "top center" as const,
  texttemplate: "%{text}",
  cliponaxis: false,
  textfont: { size: 10 },
}

export default function HourlyPlot({ activeStations, onActiveStationsChange, activeDayTypes, onActiveDayTypesChange, onActiveStationChange, externalActiveStation, dateRange: dateRangeIn, station }: {
  /** Page-level station filter; pin = single-element subset. */
  activeStations: string[]
  onActiveStationsChange: (stations: string[]) => void
  activeDayTypes: string[]
  onActiveDayTypesChange: (dayTypes: string[]) => void
  onActiveStationChange?: (station: string | null) => void
  /** Cross-plot active signal (from another plot's local hover/pin). */
  externalActiveStation?: string | null
  /** "YYYY-MM" range filter from sibling plot (e.g. plot4 / map). In
   *  single-station mode, defaults to the last 12 months of data. */
  dateRange?: { from: string, to: string }
  /** Single-station mode (canonical name): fixes the station filter, and
   *  hides the station picker + BY STATION view. */
  station?: string
}) {
  const [groupByRaw, setGroupBy] = useUrlState<GroupBy>("hg", station ? stationGroupByParam : groupByParam)
  const groupBy: GroupBy = station && groupByRaw === "station" ? "daytype" : groupByRaw
  const [direction, setDirection] = useUrlState<Direction>("hd", directionParam)
  const [legendMode, setLegendMode] = useUrlState<LegendMode>("hl", legendModeParam)
  const [xAxis, setXAxis] = useUrlState<XAxis>("hx", xAxisParam)
  const week = xAxis === "week"
  const [splitWeekendRaw, setSplitWeekend] = useUrlState<boolean>("hw", splitWeekendParam)
  const [modeReq, setModeReq] = useUrlState<PlotMode | null>("hm", modeParam)
  const [order, setOrder] = useUrlState<SeriesOrder | null>("ho", hourlyOrderParam)
  const dark = useDark()
  // Aliases mapping page-level state into the names the rest of the file uses.
  // Empty `activeStations` → "all" for chart aggregation; "Christopher Street"
  // arrives in canonical form and gets shortened to "Christopher St." inline.
  const selectedStations = useMemo(
    () => station
      ? [toShortName(station)!]
      : activeStations.length > 0
      ? activeStations.map(s => s === "Christopher Street" ? "Christopher St." : s)
      : [...STATIONS] as string[],
    [activeStations, station],
  )
  const setSelectedStations = onActiveStationsChange
  const pickerDayTypes = activeDayTypes
  const setPickerDayTypes = onActiveDayTypesChange
  const selectedDayTypes = pickerDayTypes as DayType[]

  const splittable = weekendSplittable({ groupBy, week, dayTypes: selectedDayTypes })
  const splitWeekend = splittable && splitWeekendRaw

  // What the chart aggregates over: the page-level station filter (already
  // abbreviated). Kept as a named alias for clarity in the rest of the file.
  const chartStations = selectedStations

  const { data: allRows } = useQuery({
    queryKey: ['hourly-by-station', hourlyUrl],
    refetchOnWindowFocus: false,
    refetchInterval: false,
    queryFn: async () => {
      const file = await bufferFromUrl(hourlyUrl)
      const raw: Record<string, unknown>[] = []
      await parquetRead({
        file,
        rowFormat: 'object',
        compressors,
        onComplete: data => raw.push(...data),
      })
      return hourlyRows(raw)
    },
  })

  const dateRange = useMemo(
    () => dateRangeIn ?? (station && allRows ? lastMonthsRange(allRows, 12) : undefined),
    [dateRangeIn, station, allRows],
  )
  // What the bars average over, for the subtitle: the range, cut to the months the hourly data has.
  const shownRange = useMemo(
    () => dateRange && allRows ? rangeInData(allRows, dateRange) ?? dateRange : dateRange,
    [dateRange, allRows],
  )

  const series = useMemo(
    () => allRows && hourlySeries(allRows, { groupBy, direction, week, stations: chartStations, dayTypes: selectedDayTypes, dateRange, splitWeekend }, { dark }),
    [allRows, chartStations, selectedDayTypes, groupBy, direction, dateRange, week, splitWeekend, dark],
  )
  // Mode (stacked / grouped / lines) and series order (`specs/done/plot-modes.md`).
  const modes = useMemo(() => hourlyModes({ groupBy, week }), [groupBy, week])
  const drawn = useMemo(
    () => series && hourlyLayout(series, { groupBy, week, mode: modeReq, order }),
    [series, groupBy, week, modeReq, order],
  )
  const mode = drawn?.mode ?? resolveMode(modeReq, modes)
  // The view's default mode is stored as absent; a mode the view doesn't allow is ignored.
  const setMode = useCallback(
    (m: PlotMode) => { if (modes.includes(m)) setModeReq(m === modes[0] ? null : m) },
    [setModeReq, modes],
  )
  // Dragging a legend item reorders the series (`?ho`).
  const onTraceReorder = useCallback(
    (dragged: string[]) => { if (drawn) setOrder(hourlyReorder({ groupBy, order }, drawn.display, dragged)) },
    [drawn, groupBy, order, setOrder],
  )
  // Mode and (home only) SOLO / HIGHLIGHT icons, under the legend.
  const legendControls = useLegendControls([
    modes.length > 1 && <ModeToggle key="mode" modes={modes} value={mode} onChange={setMode} />,
    !station && <LegendModeToggle key="legend" value={legendMode} onChange={setLegendMode} plotMode={mode} />,
  ])
  // The plot area's width sets the tick density, and whether every bar gets a value label.
  const container = useRef<HTMLDivElement>(null)
  const plotWidth = usePlotAreaWidth(container, plotWidthGuess)
  // A value over every bar of two grouped series on the day axis, when the bars are wide enough to carry them (a desktop
  // plot's are; a phone's aren't); else each day's peaks and trough.
  const nSeries = series?.length ?? 0
  const everyBar = !week && mode === "group" && nSeries <= 2 && plotWidth / 24 * BAR_SHARE / nSeries >= EVERY_BAR_MIN_PX

  const plotData = useMemo(() => {
    if (!drawn) return null
    const x = hourlyX(week)
    const marks = everyBar ? [] : hourlyMarks(drawn.traces, { week, mode: drawn.mode })
    const grouped = drawn.mode === "group"
    // A pinned station (a one-station filter) in HIGHLIGHT mode fades the others (pltly's `soloTrace`), so they draw.
    const fadePinned = legendMode === "highlight" && activeStations.length === 1
    return drawn.traces.map(({ name, color, y, active }, k) => {
      const text = x.map(() => "")
      for (const m of marks) if (m.s === k) text[m.i] = si(m.y)
      // A trough's label is wider than its bar and sits between taller ones; a trace draws over earlier traces' text,
      // so in a group, the trace carrying a trough draws last.
      const trough = grouped && marks.some(m => m.s === k && m.kind === "min")
      const marked = drawn.mode === "lines"
        ? { type: "scatter", mode: "lines+text", line: { color, width: 2 }, text, ...LINE_MARK_LABELS }
        : { type: "bar", marker: { color }, ...(everyBar ? GROUPED_BAR_LABELS : { text, ...MARK_LABELS }) }
      return {
        name, x, y, hovertemplate, ...marked,
        ...(trough ? { zorder: 1 } : {}),
        // BY STATION: non-active stations stay in the legend (matches pltly's solo behavior).
        ...(groupBy === "station" ? { visible: active || fadePinned ? true : 'legendonly' as any } : {}),
      } as Data
    })
  }, [drawn, everyBar, groupBy, week, legendMode, activeStations.length])

  const titleText = hourlyTitle({ groupBy, direction, week })

  useActions({
    'hourly:entry': { label: "Hourly: entries", group: "Hourly plot", defaultBindings: ["h n"], handler: () => setDirection("entry") },
    'hourly:exit': { label: "Hourly: exits", group: "Hourly plot", defaultBindings: ["h x"], handler: () => setDirection("exit") },
    'hourly:24h': { label: "Hourly: 24h axis", group: "Hourly plot", keywords: ["day"], defaultBindings: ["h d"], handler: () => setXAxis("day") },
    'hourly:week': { label: "Hourly: week axis", group: "Hourly plot", defaultBindings: ["h w"], handler: () => setXAxis("week") },
    ...(station ? {} : {
      'hourly:by-station': { label: "Hourly: by station", group: "Hourly plot", defaultBindings: ["h s"], handler: () => setGroupBy("station") },
    }),
    'hourly:by-daytype': { label: "Hourly: by day type", group: "Hourly plot", keywords: ["weekday", "weekend"], defaultBindings: ["h t"], handler: () => setGroupBy("daytype") },
    'hourly:by-direction': { label: "Hourly: entries vs. exits", group: "Hourly plot", keywords: ["direction"], defaultBindings: ["h r"], handler: () => setGroupBy("direction") },
    'hourly:lines': { label: "Hourly: lines", group: "Hourly plot", keywords: ["mode"], defaultBindings: ["h l"], handler: () => setMode("lines") },
    'hourly:stack': { label: "Hourly: stacked bars", group: "Hourly plot", keywords: ["mode"], defaultBindings: ["h k"], handler: () => setMode("stack") },
    'hourly:group': { label: "Hourly: grouped bars", group: "Hourly plot", keywords: ["mode"], defaultBindings: ["h g"], handler: () => setMode("group") },
    'hourly:order-reset': { label: "Hourly: default series order", group: "Hourly plot", keywords: ["legend", "sort", "reorder"], handler: () => setOrder(null) },
    'hourly:split-weekend': {
      label: "Hourly: split weekend into Sat / Sun (24h, by day type)",
      group: "Hourly plot",
      keywords: ["saturday", "sunday", "weekend"],
      defaultBindings: ["h e"],
      handler: () => setSplitWeekend(!splitWeekendRaw),
    },
    ...(station ? {} : {
      'hourly:solo': { label: "Hourly legend: solo (hide others)", group: "Hourly plot", defaultBindings: ["h o"], handler: () => setLegendMode("solo") },
      'hourly:highlight': { label: "Hourly legend: highlight (fade others)", group: "Hourly plot", defaultBindings: ["h h"], handler: () => setLegendMode("highlight") },
    }),
  })

  // Track active (hover OR pin) trace for the subtitle badge.
  const [activeTraceName, setActiveTraceName] = useState<string | null>(null)

  const handleActiveTrace = useCallback((name: string | null) => {
    setActiveTraceName(name)
    if (!onActiveStationChange) return
    if (!name || groupBy !== "station") {
      onActiveStationChange(null)
      return
    }
    // Map legend name ("Christopher St." abbreviation) back to canonical station.
    onActiveStationChange(name === "Christopher St." ? "Christopher Street" : name)
  }, [onActiveStationChange, groupBy])

  // Share `entries_vs_exits.pqt` with `EntriesVsExitsBars` (same react-query
  // cache key) purely for the per-month day counts driving the subtitle.
  const { data: evePayload } = useEntriesVsExits()
  const dayCountBreakdown = useMemo(() => {
    if (!shownRange) return null
    const totals = dayCountsInRange(evePayload, shownRange.from, shownRange.to)
    const SHORT = { weekday: 'wkdy', saturday: 'Sat', sunday: 'Sun', holiday: 'hol' } as const
    // Only include the day-types actually selected in the picker (weekend →
    // sat+sun); everything else would be misleading in the "N days averaged" count.
    const activeRaw = new Set(week ? selectedDayTypes.filter(dt => dt !== "holiday") : selectedDayTypes)
    const parts: string[] = []
    let total = 0
    for (const dt of ['weekday', 'saturday', 'sunday', 'holiday'] as const) {
      if (!activeRaw.has(dt)) continue
      const n = totals[dt]
      if (n > 0) parts.push(`${n} ${SHORT[dt]}`)
      total += n
    }
    return total > 0 ? { total, parts } : null
  }, [evePayload, shownRange, selectedDayTypes, week])

  // Build subtitle with filter badges (station active, day types) + static text.
  const subtitle: React.ReactNode = useMemo(() => {
    const badges: React.ReactNode[] = []
    // Active station: local legend hover/pin OR cross-plot external signal.
    const activeStation = (activeTraceName && groupBy === "station") ? activeTraceName : null
    const crossPlotStation = (!activeStation && externalActiveStation && groupBy === "station")
      ? (externalActiveStation === "Christopher Street" ? "Christopher St." : externalActiveStation)
      : null
    const displayStation = activeStation ?? crossPlotStation
    if (displayStation) {
      badges.push(
        <span key="station" className="filter-badge">
          {displayStation}
          <span className="clear-filter" onClick={() => onActiveStationsChange([...CANONICAL_STATIONS] as string[])}>&times;</span>
        </span>
      )
    }
    if (pickerDayTypes.length < DAY_TYPES.length) {
      badges.push(
        <span key="daytypes" className="filter-badge">
          {dayTypesLabel(pickerDayTypes)}
          <span className="clear-filter" onClick={() => setPickerDayTypes([...DAY_TYPES])}>&times;</span>
        </span>
      )
    }
    const rangeText = shownRange
      ? `${shownRange.from} – ${shownRange.to}`
      : "2017–present"
    // "N days (X wkdy + Y Sat + Z Sun) avg" — mirrors the EvE bars subtitle so
    // the reader knows how many typical days went into each hourly average.
    const avgText = dayCountBreakdown
      ? `${dayCountBreakdown.total} days (${dayCountBreakdown.parts.join(' + ')}) avg`
      : "averaged"
    const rangeAvg = `${rangeText}, ${avgText}`
    if (badges.length === 0) return rangeAvg
    return <>{badges} · {rangeAvg}</>
  }, [activeTraceName, externalActiveStation, groupBy, pickerDayTypes, onActiveStationsChange, setPickerDayTypes, shownRange, dayCountBreakdown])

  // Pin = page-level `activeStations.length === 1`. Map full → trace display name.
  const soloTraceName = useMemo(() => {
    if (groupBy !== "station") return null
    if (activeStations.length !== 1) return null
    const s = activeStations[0]
    const mapped = s === "Christopher Street" ? "Christopher St." : s
    return (STATIONS as readonly string[]).includes(mapped) ? mapped : null
  }, [activeStations, groupBy])

  const handleSoloTraceChange = useCallback((name: string | null) => {
    if (groupBy !== "station") return
    if (!name) { onActiveStationsChange([...CANONICAL_STATIONS] as string[]); return }
    const canonical = name === "Christopher St." ? "Christopher Street" : name
    onActiveStationsChange([canonical])
  }, [onActiveStationsChange, groupBy])

  // External active-trace: map full station name → trace name (with abbrev).
  const externalActiveTrace = useMemo(() => {
    if (externalActiveStation === undefined || externalActiveStation === null) return undefined
    if (groupBy !== "station") return undefined
    const mapped = externalActiveStation === "Christopher Street" ? "Christopher St." : externalActiveStation
    return (STATIONS as readonly string[]).includes(mapped) ? mapped : undefined
  }, [externalActiveStation, groupBy])

  const ticks = useMemo(() => week ? weekTicks(plotWidth) : hourTicks(plotWidth), [week, plotWidth])
  const layout = useMemo(() => ({
    // The view's modes and their defaults: `hourlyModes`. Lines ignore `barmode`.
    barmode: mode === "stack" ? "stack" as const : "group" as const,
    xaxis: week
      // Segment dividers (`shapes`) replace the vertical gridlines, which would sit every 6h.
      ? { type: "category" as const, tickmode: "array" as const, tickvals: ticks.idxs.map(i => WEEK_HOURS[i]), ticktext: ticks.text, tickangle: 0, showgrid: false, automargin: true }
      : { tickmode: "array" as const, tickvals: ticks.idxs, ticktext: ticks.text, tickangle: 0 },
    shapes: week
      ? WEEK_DIVIDERS.map(x => ({
          type: "line" as const, xref: "x" as const, yref: "paper" as const,
          x0: x, x1: x, y0: 0, y1: 1,
          line: { color: "rgba(128, 128, 128, 0.6)", width: 1 },
        }))
      : [],
    // SI ticks ("4.5k", not "4500") so single-station magnitudes fit the
    // narrow-viewport left margin.
    yaxis: { tickformat: "~s" },
    legend: { traceorder: drawn?.legend ?? "reversed" } as Partial<Legend>,
  }), [week, ticks, mode, drawn?.legend])

  return (
    <div className="plot-container" ref={container}>
      <Plot
        id="hourly"
        title={titleText}
        subtitle={subtitle}
        data={plotData ?? undefined}
        soloMode={legendMode === "solo" ? "hide" : "fade"}
        activeStyle={activeLine}
        onActiveTraceChange={handleActiveTrace}
        soloTrace={soloTraceName}
        onSoloTraceChange={handleSoloTraceChange}
        externalActiveTrace={externalActiveTrace}
        onTraceReorder={onTraceReorder}
        legendRow={legendControls.legendRow}
        layout={layout}
      />
      <div className="plot-toggles" data-pltly-keep-pin>
        {groupBy !== "direction" && (
          <ToggleButtonGroup size="small" exclusive value={direction} onChange={(_, v) => v && setDirection(v)}>
            <ToggleButton value="entry">Entry</ToggleButton>
            <ToggleButton value="exit">Exit</ToggleButton>
          </ToggleButtonGroup>
        )}
        <ToggleButtonGroup size="small" exclusive value={xAxis} onChange={(_, v) => v && setXAxis(v)}>
          <ToggleButton value="day">24h</ToggleButton>
          <ToggleButton value="week">Week</ToggleButton>
        </ToggleButtonGroup>
        <ToggleButtonGroup size="small" exclusive value={groupBy} onChange={(_, v) => v && setGroupBy(v)}>
          {!station && <ToggleButton value="station">By Station</ToggleButton>}
          <ToggleButton value="daytype">By Day Type</ToggleButton>
          <ToggleButton value="direction">By Direction</ToggleButton>
        </ToggleButtonGroup>
        {legendControls.inRow}
        {splittable && (
          <ToggleButtonGroup size="small" exclusive value={splitWeekend ? "split" : "merge"} onChange={(_, v) => v && setSplitWeekend(v === "split")}>
            <ToggleButton value="merge">Weekend</ToggleButton>
            <ToggleButton value="split">Sat · Sun</ToggleButton>
          </ToggleButtonGroup>
        )}
        {!station && <>
          <MultiSelect
            label="Stations"
            panelProps={keepPinPanel}
            items={STATIONS.map(s => ({ value: s, color: STATION_COLORS[s], href: stationPath(fromShortName(s)) }))}
            selected={selectedStations}
            onChange={stations => setSelectedStations(stations.map(s => s === "Christopher St." ? "Christopher Street" : s))}
            groupSections={STATION_GROUP_SECTIONS}
            renderLink={stationRowLink}
          />
        </>}
        <DayTypeDropdown selected={pickerDayTypes} onChange={setPickerDayTypes} />
      </div>
    </div>
  )
}

