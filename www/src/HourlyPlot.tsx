import { ToggleButton, ToggleButtonGroup } from "@mui/material"
import { useQuery } from "@tanstack/react-query"
import { parquetRead } from "hyparquet"
import { bufferFromUrl } from "./parquet-buffer"
import { compressors } from "./parquet-compressors"
import { useCallback, useMemo, useState } from "react"
import { useEntriesVsExits, dayCountsInRange } from "./entries-vs-exits-data"
import { Data, Legend } from "plotly.js"
import { resolve as dvcResolve } from 'virtual:dvc-data'
import { codeParam, useUrlState } from "use-prms"
import { Plot, hovertemplate } from "./plot-utils"
import { StationDropdown } from "./StationDropdown"
import type { StationGroup } from "./stations"
import {
  DAY_TYPES as PICKER_DAY_TYPES,
  DAY_TYPE_COLORS as PICKER_DAY_TYPE_COLORS,
  DAY_TYPE_LABELS as PICKER_DAY_TYPE_LABELS,
  type DayType as PickerDayType,
} from "./dayTypes"
import { STATIONS as CANONICAL_STATIONS, fromShortName, stationPath, toShortName } from "./stations"
import { HOUR_LABELS, WEEK_DIVIDERS, WEEK_HOURS, WEEK_SEGMENTS, WEEK_TICKS, hourlyMeans, weekValues } from "./hour-of-week"

const height = 450

const resolved = dvcResolve('hourly.pqt')
const hourlyUrl = resolved.startsWith('/') ? `${window.location.origin}${resolved}` : resolved

const STATIONS = [
  "Christopher St.", "9th Street", "14th Street", "23rd Street", "33rd Street",
  "WTC", "Newark", "Harrison", "Journal Square", "Grove Street",
  "Exchange Place", "Newport", "Hoboken",
] as const

const STATION_COLORS: Record<string, string> = {
  "Christopher St.": "#636efa",
  "9th Street": "#EF553B",
  "14th Street": "#00cc96",
  "23rd Street": "#ab63fa",
  "33rd Street": "#FFA15A",
  "WTC": "#19d3f3",
  "Newark": "#FF6692",
  "Harrison": "#B6E880",
  "Journal Square": "#FF97FF",
  "Grove Street": "#FECB52",
  "Exchange Place": "#636efa",
  "Newport": "#EF553B",
  "Hoboken": "#00cc96",
}

const NY_STATIONS = ["Christopher St.", "9th Street", "14th Street", "23rd Street", "33rd Street", "WTC"] as const
const NJ_STATIONS = ["Newark", "Harrison", "Journal Square", "Grove Street", "Exchange Place", "Newport", "Hoboken"] as const

const NWK_WTC = ["Newark", "Harrison", "Journal Square", "Grove Street", "Exchange Place", "WTC"] as const
const JSQ_33 = ["Journal Square", "Grove Street", "Newport", "Hoboken", "Christopher St.", "9th Street", "14th Street", "23rd Street", "33rd Street"] as const
const HOB_33 = ["Hoboken", "Christopher St.", "9th Street", "14th Street", "23rd Street", "33rd Street"] as const
const HOB_WTC = ["Hoboken", "Newport", "Exchange Place", "WTC"] as const

const LINE_GROUPS: StationGroup[] = [
  { label: "NWK\u2013WTC", color: "#D93A30", stations: NWK_WTC },
  { label: "JSQ\u201333", color: "#F0A81C", stations: JSQ_33 },
  { label: "HOB\u201333", color: "#0082C6", stations: HOB_33 },
  { label: "HOB\u2013WTC", color: "#00A84F", stations: HOB_WTC },
]

const REGION_GROUPS: StationGroup[] = [
  { label: "New York", color: "#aaa", stations: NY_STATIONS },
  { label: "New Jersey", color: "#aaa", stations: NJ_STATIONS },
]

type DayType = "weekday" | "saturday" | "sunday" | "holiday"
type GroupBy = "station" | "daytype" | "direction"
type Direction = "entry" | "exit"
type LegendMode = "solo" | "highlight"
/** X axis: the 24 hours of an average day, or a week's three day types in sequence (Sun, Mon–Fri, Sat). */
type XAxis = "day" | "week"

const DAY_TYPES: DayType[] = ["weekday", "saturday", "sunday", "holiday"]

// Picker is 3-value (Weekday/Weekend/Holiday) shared via URL `?d=` with
// RidesPlot + EntriesVsExitsBars. We expand "weekend" → ["saturday","sunday"]
// at the data-aggregation step so the underlying 4-value model still works.
const PICKER_TO_RAW: Record<PickerDayType, DayType[]> = {
  weekday: ["weekday"],
  weekend: ["saturday", "sunday"],
  holiday: ["holiday"],
}

const groupByParam = codeParam<GroupBy>("station", { station: "s", daytype: "d", direction: "r" })
// Single-station mode (per-station pages) has no BY STATION view.
const stationGroupByParam = codeParam<GroupBy>("daytype", { station: "s", daytype: "d", direction: "r" })
const directionParam = codeParam<Direction>("entry", { entry: "n", exit: "x" })

const DIRECTION_COLORS: Record<Direction, string> = {
  entry: "#22c55e",
  exit: "#f97316",
}
const DIRECTION_LABELS: Record<Direction, string> = {
  entry: "Entries",
  exit: "Exits",
}
const legendModeParam = codeParam<LegendMode>("solo", { solo: "s", highlight: "h" })
const xAxisParam = codeParam<XAxis>("day", { day: "d", week: "w" })

const DAY_TYPE_LABELS: Record<string, string> = {
  weekday: "Weekday", saturday: "Saturday", sunday: "Sunday", holiday: "Holiday",
  weekend: "Weekend",
}

const DAY_TYPE_COLORS: Record<string, string> = {
  weekday: "#ef4444",
  saturday: "#3b82f6",
  sunday: "#8b5cf6",
  holiday: "#10b981",
  weekend: "#3b82f6",
}


// Text-label attributes for grouped bars (BY DAY TYPE / BY DIRECTION). Compact
// SI-suffix format (`%{y:.2s}` → "1.2k", "12k") keeps the labels short enough
// to sit above narrow bars without overlapping the neighbour.
const GROUPED_BAR_LABELS = {
  textposition: "outside" as const,
  texttemplate: "%{y:.2s}",
  cliponaxis: false,
  textfont: { size: 9 },
  textangle: 0,
}

type HourlyRow = {
  year: number
  month: number
  station: string
  hour: number
  avg_weekday_entry: number
  avg_saturday_entry: number
  avg_sunday_entry: number
  avg_weekday_exit: number
  avg_saturday_exit: number
  avg_sunday_exit: number
  avg_holiday_entries: number
  avg_holiday_exits: number
}

function colKey(dayType: DayType, direction: Direction): keyof HourlyRow {
  if (dayType === "holiday") {
    return direction === "entry" ? "avg_holiday_entries" : "avg_holiday_exits"
  }
  return `avg_${dayType}_${direction}` as keyof HourlyRow
}

/** Last 12 months present in the hourly data, as a "YYYY-MM" range. */
function lastYearRange(rows: { year: number, month: number }[]): { from: string, to: string } | undefined {
  if (rows.length === 0) return undefined
  let max = 0
  for (const r of rows) max = Math.max(max, r.year * 12 + r.month - 1)
  const fmt = (n: number) => `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`
  return { from: fmt(max - 11), to: fmt(max) }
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
  // Derived 4-value list (weekend expanded to sat+sun) for the existing data
  // aggregation code that operates on raw day-types.
  const selectedDayTypes = useMemo<DayType[]>(
    () => (pickerDayTypes as PickerDayType[]).flatMap(d => PICKER_TO_RAW[d] ?? []),
    [pickerDayTypes],
  )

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
      const num = (v: unknown) => Number(v) || 0
      return raw.map(r => ({
        year: num(r['Year']),
        month: num(r['Month']),
        station: r['Station'] as string,
        hour: num(r['Hour']),
        avg_weekday_entry: num(r['Avg Weekday Entry']),
        avg_saturday_entry: num(r['Avg Saturday Entry']),
        avg_sunday_entry: num(r['Avg Sunday Entry']),
        avg_weekday_exit: num(r['Avg Weekday Exit']),
        avg_saturday_exit: num(r['Avg Saturday Exit']),
        avg_sunday_exit: num(r['Avg Sunday Exit']),
        avg_holiday_entries: num(r['Avg Holiday Entries']),
        avg_holiday_exits: num(r['Avg Holiday Exits']),
      }))
    },
  })

  const dateRange = useMemo(
    () => dateRangeIn ?? (station && allRows ? lastYearRange(allRows) : undefined),
    [dateRangeIn, station, allRows],
  )

  const plotData = useMemo(() => {
    if (!allRows) return null
    const inRange = dateRange
      ? (r: typeof allRows[number]) => {
          const ym = `${r.year}-${String(r.month).padStart(2, '0')}`
          return ym >= dateRange.from && ym <= dateRange.to
        }
      : () => true
    // For aggregating views (direction/daytype), narrow rows to active
    // stations. BY STATION renders one trace per station and uses all rows
    // (legendonly hides the non-active ones — see below).
    const inDateRange = allRows.filter(inRange)
    const filtered = inDateRange.filter(r => chartStations.includes(r.station))
    const x = week ? WEEK_HOURS : hours24
    // Holidays fall on no fixed day of the week, so the week axis leaves them out.
    const weekDayTypes = selectedDayTypes.filter((dt): dt is Exclude<DayType, "holiday"> => dt !== "holiday")
    // One series over `x`: on the day axis, averaged across the selected day
    // types; on the week axis, each day type's hours in their days' slots.
    // `scale` turns a per-station mean into a sum over that many stations
    // (EvE bars' "sum across stations × avg across months" semantics).
    const series = (rows: HourlyRow[], col: (dt: DayType) => keyof HourlyRow, scale = 1) => week
      ? weekValues(Object.fromEntries(weekDayTypes.map(dt => [dt, hourlyMeans(rows, [r => r[col(dt)] as number], scale)])))
      : hourlyMeans(rows, selectedDayTypes.map(dt => (r: HourlyRow) => r[col(dt)] as number), scale)
    // Value labels above grouped bars, on the day axis only: 72 bars leave no room.
    const labels = week ? {} : GROUPED_BAR_LABELS

    if (groupBy === "direction") {
      // One trace per direction (entries/exits), summed across stations × day types.
      const specs: { dir: Direction, label: string, color: string }[] = [
        { dir: "entry", label: DIRECTION_LABELS.entry, color: DIRECTION_COLORS.entry },
        { dir: "exit", label: DIRECTION_LABELS.exit, color: DIRECTION_COLORS.exit },
      ]
      return specs.map(({ dir, label, color }) => ({
        name: label, type: "bar", x, y: series(filtered, dt => colKey(dt, dir), chartStations.length),
        marker: { color }, hovertemplate, ...labels,
      }) as Data)
    }

    if (groupBy === "station") {
      // One trace per station, averaged across selected day types. Use all
      // date-ranged rows so legendonly traces still have real data.
      // Render all stations so legend stays a discovery surface; hide
      // non-active ones via `visible: 'legendonly'` (matches pltly's solo
      // behavior). When activeStations is the full set, all show.
      const activeSet = new Set(chartStations)
      return [...STATIONS].map(station => ({
        name: station,
        type: "bar",
        x,
        y: series(inDateRange.filter(r => r.station === station), dt => colKey(dt, direction)),
        marker: { color: STATION_COLORS[station] },
        hovertemplate,
        visible: activeSet.has(station) ? true : 'legendonly' as any,
      }) as Data)
    }

    // BY DAY TYPE
    if (week) {
      // One trace per day type, each filling only its own days; stacked, so
      // every hour shows a single bar. Traces go Sat, Weekday, Sun, so the
      // (reversed) legend reads in axis order.
      const order = WEEK_SEGMENTS.map(d => d.dayType).reverse()
      return order.filter(dt => weekDayTypes.includes(dt)).map(dt => ({
        name: DAY_TYPE_LABELS[dt],
        type: "bar",
        x,
        y: weekValues({ [dt]: hourlyMeans(filtered, [r => r[colKey(dt, direction)] as number], chartStations.length) }),
        marker: { color: DAY_TYPE_COLORS[dt] },
        hovertemplate,
      }) as Data)
    }
    // One trace per day type, merging sat+sun into "Weekend" when both selected
    const hasSat = selectedDayTypes.includes("saturday")
    const hasSun = selectedDayTypes.includes("sunday")
    const mergeWeekend = hasSat && hasSun

    type TraceSpec = { label: string, cols: DayType[], color: string }
    const specs: TraceSpec[] = []
    for (const dt of selectedDayTypes) {
      if (mergeWeekend && dt === "sunday") continue
      if (mergeWeekend && dt === "saturday") {
        specs.push({ label: "Weekend", cols: ["saturday", "sunday"], color: DAY_TYPE_COLORS.weekend })
      } else {
        specs.push({ label: DAY_TYPE_LABELS[dt], cols: [dt], color: DAY_TYPE_COLORS[dt] })
      }
    }
    return specs.map(({ label, cols, color }) => ({
      name: label,
      type: "bar",
      x,
      y: hourlyMeans(filtered, cols.map(dt => (r: HourlyRow) => r[colKey(dt, direction)] as number), chartStations.length),
      marker: { color },
      hovertemplate,
      ...labels,
    }) as Data)
  }, [allRows, chartStations, selectedDayTypes, groupBy, direction, dateRange, week])

  const dirLabel = direction === "entry" ? "entries" : "exits"
  const groupLabel = groupBy === "station" ? "by station" : groupBy === "daytype" ? "by day type" : "by direction"
  const titleText = week
    ? groupBy === "direction"
      ? "Avg hourly entries vs. exits, over the week"
      : `Avg hourly ${dirLabel} over the week${groupBy === "station" ? ", by station" : ""}`
    : groupBy === "direction"
    ? "Avg hourly entries vs. exits"
    : `Avg hourly ${dirLabel} ${groupLabel}`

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
    if (!dateRange) return null
    const totals = dayCountsInRange(evePayload, dateRange.from, dateRange.to)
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
  }, [evePayload, dateRange, selectedDayTypes, week])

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
    if (pickerDayTypes.length < PICKER_DAY_TYPES.length) {
      const parts = pickerDayTypes.map(dt => PICKER_DAY_TYPE_LABELS[dt] ?? dt)
      badges.push(
        <span key="daytypes" className="filter-badge">
          {parts.join(", ")}
          <span className="clear-filter" onClick={() => setPickerDayTypes([...PICKER_DAY_TYPES])}>&times;</span>
        </span>
      )
    }
    const rangeText = dateRange
      ? `${dateRange.from} – ${dateRange.to}`
      : "2017–present"
    // "N days (X wkdy + Y Sat + Z Sun) avg" — mirrors the EvE bars subtitle so
    // the reader knows how many typical days went into each hourly average.
    const avgText = dayCountBreakdown
      ? `${dayCountBreakdown.total} days (${dayCountBreakdown.parts.join(' + ')}) avg`
      : "averaged"
    const rangeAvg = `${rangeText}, ${avgText}`
    if (badges.length === 0) return rangeAvg
    return <>{badges} · {rangeAvg}</>
  }, [activeTraceName, externalActiveStation, groupBy, pickerDayTypes, onActiveStationsChange, setPickerDayTypes, dateRange, dayCountBreakdown])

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

  const layout = useMemo(() => ({
    // Group side-by-side when there are few traces (2-3 day-types or the 2
    // direction traces); keep stacked for BY STATION where 13 traces would
    // overwhelm a group layout. On the week axis, day-type traces fill
    // disjoint days, so stacking leaves one bar per hour.
    barmode: (groupBy === "station" || (week && groupBy === "daytype") ? "stack" : "group") as "stack" | "group",
    xaxis: week
      // Segment dividers (`shapes`) replace the vertical gridlines, which would sit every 6h.
      ? { type: "category" as const, tickmode: "array" as const, ...WEEK_TICKS, tickangle: -45, showgrid: false, automargin: true }
      : { tickmode: "array" as const, tickvals: hours24, ticktext: HOUR_LABELS, tickangle: -45 },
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
    legend: { traceorder: "reversed" } as Partial<Legend>,
  }), [groupBy, week])

  return (
    <div className="plot-container">
      <Plot
        id="hourly"
        title={titleText}
        subtitle={subtitle}
        data={plotData ?? undefined}
        soloMode={legendMode === "solo" ? "hide" : "fade"}
        fadeOpacity={0.15}
        onActiveTraceChange={handleActiveTrace}
        soloTrace={soloTraceName}
        onSoloTraceChange={handleSoloTraceChange}
        externalActiveTrace={externalActiveTrace}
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
        {!station && <>
          <ToggleButtonGroup size="small" exclusive value={legendMode} onChange={(_, v) => v && setLegendMode(v)}>
            <ToggleButton value="solo">Solo</ToggleButton>
            <ToggleButton value="highlight">Highlight</ToggleButton>
          </ToggleButtonGroup>
          <StationDropdown
            stations={[...STATIONS]}
            colors={STATION_COLORS}
            selected={selectedStations}
            onChange={stations => setSelectedStations(stations.map(s => s === "Christopher St." ? "Christopher Street" : s))}
            lineGroups={LINE_GROUPS}
            regionGroups={REGION_GROUPS}
            stationHref={s => stationPath(fromShortName(s))}
          />
        </>}
        <StationDropdown
          label="Day Types"
          stations={[...PICKER_DAY_TYPES]}
          colors={PICKER_DAY_TYPE_COLORS}
          selected={pickerDayTypes}
          nameMap={PICKER_DAY_TYPE_LABELS}
          onChange={v => setPickerDayTypes(v)}
        />
      </div>
    </div>
  )
}

const hours24 = Array.from({ length: 24 }, (_, i) => i)
