import React from "react"
import { ToggleButton, ToggleButtonGroup } from "@mui/material"
import { useQuery } from "@tanstack/react-query"
import { parquetRead } from "hyparquet"
import { bufferFromUrl } from "./parquet-buffer"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Data, Layout, Legend } from "plotly.js"
import { MultiSelect } from "tk-multi-select"
import { keepPinPanel } from "./keep-pin"
import { useUrlState } from "use-prms"
import { resolve as dvcResolve } from 'virtual:dvc-data'
import { type LegendMode, legendModeParam } from "pltly/core"
import { LegendModeToggle, useLegendControls } from "./LegendModeToggle"
import { Plot, blendAvgColor, hovertemplate, hovertemplatePct, isDark, useDark, yearColor } from "./plot-utils"
import { rollingAvg } from "./rolling-avg"
import type { StationGroup } from "./stations"
import {
  ABBREV_TO_CROSSING, ABBREV_TO_TYPE, type BtMode, type BtSeries, type BtTimeRange, CROSSINGS, CROSSING_ABBREV,
  CROSSING_COLORS, HUDSON_CROSSINGS, MONTHLY_TITLE, MONTHS, SI_CROSSINGS, type StackBy, type TrafficRow, VEHICLE_TYPES,
  VEHICLE_TYPE_ABBREV, VEHICLE_TYPE_COLORS, btCrossingSubtitle, btModeParam, btTimeRangeParam, btTypeSuffix,
  crossingsParam, dataEnd, dataRangeLabel, ezpassRows, ezpassSeries, monthlyByYear, stackAvg, stackByParam,
  stackTotals, trafficRows, trafficSeries, trafficTitle, vehicleTypesParam, vs2019Series,
} from "./bt-view"
import BTFlowMap from "./BTFlowMap"

const REGION_GROUPS: StationGroup[] = [
  { label: "Hudson River", color: "#aaa", values: [...HUDSON_CROSSINGS] },
  { label: "Staten Island", color: "#aaa", values: [...SI_CROSSINGS] },
]

// --- Data hooks ---

function dvcUrl(name: string): string {
  const resolved = dvcResolve(name)
  return resolved.startsWith('/') ? `${window.location.origin}${resolved}` : resolved
}

async function readRows(url: string): Promise<Record<string, unknown>[]> {
  const file = await bufferFromUrl(url)
  const raw: Record<string, unknown>[] = []
  await parquetRead({ file, rowFormat: 'object', onComplete: data => raw.push(...data) })
  return raw
}

function useAllTrafficData() {
  const url = dvcUrl('bt-traffic.pqt')
  return useQuery({
    queryKey: ['bt-traffic-all', url],
    queryFn: async () => trafficRows(await readRows(url)),
  })
}

function useEZPassData() {
  const url = dvcUrl('bt-ezpass.pqt')
  return useQuery({
    queryKey: ['bt-ezpass', url],
    queryFn: async () => ezpassRows(await readRows(url)),
  })
}

// --- Traces ---

// Unselected same-dim series stay in the legend as `visible: 'legendonly'` (no bars or line, but the legend doesn't
// reflow on every selection change).
const legendOnly = (s: BtSeries<unknown>) => s.visible ? {} : { visible: 'legendonly' as const }

function barTraces(series: BtSeries[]): Data[] {
  return series.map(s => ({
    name: s.name, x: s.x, y: s.y, type: "bar", marker: { color: s.color }, hovertemplate, ...legendOnly(s),
  }) as Data)
}

function vs2019Traces(series: BtSeries[], baselineEnd: Date): Data[] {
  return [
    ...series.map(s => ({
      name: s.name, x: s.x, y: s.y, type: "scatter", mode: "lines", line: { color: s.color, width: 2 },
      hovertemplate: hovertemplatePct, ...legendOnly(s),
    }) as Data),
    {
      name: "2019 baseline",
      x: [new Date(2020, 0, 1), baselineEnd],
      y: [1, 1],
      type: "scatter",
      mode: "lines",
      line: { color: "#888", width: 1, dash: "dash" },
      showlegend: false,
      hoverinfo: "skip",
    } as Data,
  ]
}

function ezpassTraces(series: BtSeries<number>[]): Data[] {
  return series.map(s => ({
    name: s.name, x: s.x, y: s.y, type: "scatter", mode: "lines+markers", line: { color: s.color, width: 2 },
    marker: { color: s.color, size: 4 }, hovertemplate: hovertemplatePct, ...legendOnly(s),
  }) as Data)
}

// --- Main traffic plot ---

function TrafficPlot({
  allRows,
  selectedCrossings, setSelectedCrossings,
  selectedTypes, setSelectedTypes,
  activeYear,
  subtitleNode,
  externalHoverCrossing,
  onEffectiveChange,
}: {
  allRows: TrafficRow[] | null | undefined
  selectedCrossings: string[], setSelectedCrossings: (v: string[]) => void
  selectedTypes: string[], setSelectedTypes: (v: string[]) => void
  activeYear: string | null
  subtitleNode: React.ReactNode
  /** Crossing hovered on the map (full name). When set, this plot's bars
   *  highlight that crossing too (pltly `externalActiveTrace`), and the
   *  "effective" narrowing folds it in so chips + BTMonthlyPlot brush. */
  externalHoverCrossing?: string | null
  onEffectiveChange?: (eff: { crossings: string[], types: string[] }) => void
}) {
  const [mode, setMode] = useUrlState<BtMode>("m", btModeParam)
  const [stackBy, setStackBy] = useUrlState<StackBy>("g", stackByParam)
  const [timeRange, setTimeRange] = useUrlState<BtTimeRange>("t", btTimeRangeParam)
  const [legendMode, setLegendMode] = useUrlState<LegendMode>("l", legendModeParam)
  const { data: ezpassRows } = useEZPassData()

  const isEZPass = mode === "ezpass"
  const isVs2019 = mode === "vs2019"
  const isTraffic = mode === "traffic"
  // SOLO / HIGHLIGHT (traffic and % of 2019): icons under the legend, or (a horizontal legend, on narrow screens) in
  // the controls.
  const legendControls = useLegendControls([
    (isTraffic || isVs2019) && <LegendModeToggle key="legend" value={legendMode} onChange={setLegendMode} plotMode={isTraffic ? "stack" : "lines"} />,
  ])

  // `selected` is the URL-bound canonical state for each dim; `active` is
  // "what to actually use" (falls back to all when nothing is selected).
  const activeCrossings = useMemo(() =>
    selectedCrossings.length > 0 ? selectedCrossings : [...CROSSINGS],
    [selectedCrossings])
  const activeTypes = useMemo(() =>
    selectedTypes.length > 0 ? selectedTypes : [...VEHICLE_TYPES],
    [selectedTypes])

  // Hover (transient, both modes) + HIGHLIGHT-mode click (sticky in
  // HIGHLIGHT only). In SOLO mode, click writes URL via setSelectedCrossings
  // — activeTraceName stays for hover only.
  const [hoverTraceName, setHoverTraceName] = useState<string | null>(null)
  // Map's hovered crossing translated to legend abbrev. Folded into the
  // transient narrowing alongside this plot's own hover so map-hover and
  // legend-hover behave the same (chip + BTMonthlyPlot brush + bar highlight).
  const externalHoverAbbrev = useMemo(
    () => externalHoverCrossing ? (CROSSING_ABBREV[externalHoverCrossing] ?? null) : null,
    [externalHoverCrossing],
  )
  const [activeTraceName, setActiveTraceName] = useState<string | null>(null)

  // "Effective" narrowing for plot2 brushing + the subtitle badges: includes
  // transient hover (so hovering Holland LI brushes plot2 to Holland) on top
  // of the URL-bound `selectedCrossings`/`selectedTypes` filter. Map-side
  // hover is folded in via `externalHoverCrossing` (always a crossing, so it
  // always narrows the crossing dim — even in BY VEHICLE).
  const transientTraceName = hoverTraceName ?? activeTraceName
  const effectiveCrossings = useMemo(() => {
    if (externalHoverCrossing) return [externalHoverCrossing]
    if (transientTraceName && stackBy === "crossing") {
      const full = ABBREV_TO_CROSSING[transientTraceName]
      if (full) return [full]
    }
    return activeCrossings
  }, [externalHoverCrossing, transientTraceName, stackBy, activeCrossings])
  const effectiveTypes = useMemo(() => {
    if (transientTraceName && stackBy === "vehicle") {
      const full = ABBREV_TO_TYPE[transientTraceName]
      if (full) return [full]
    }
    return activeTypes
  }, [transientTraceName, stackBy, activeTypes])

  useEffect(() => {
    onEffectiveChange?.({ crossings: effectiveCrossings, types: effectiveTypes })
  }, [effectiveCrossings, effectiveTypes, onEffectiveChange])

  // SOLO mode: drive pltly's solo from selectedCrossings when narrowed to
  //   one item (legend-click and dropdown "Only" produce the same state).
  //   For 2+ selected, we don't use pltly's solo — visibility is baked at
  //   the data layer below.
  // HIGHLIGHT mode: pltly's solo follows transient activeTraceName.
  const soloTrace = useMemo<string | null>(() => {
    if (legendMode === "highlight") return activeTraceName
    if (stackBy === "crossing") {
      return selectedCrossings.length === 1
        ? CROSSING_ABBREV[selectedCrossings[0]] ?? null
        : null
    }
    return selectedTypes.length === 1
      ? VEHICLE_TYPE_ABBREV[selectedTypes[0]] ?? null
      : null
  }, [legendMode, stackBy, selectedCrossings, selectedTypes, activeTraceName])

  const handleSoloTraceChange = useCallback((name: string | null) => {
    if (legendMode === "highlight") {
      setActiveTraceName(name)
      return
    }
    setActiveTraceName(null)
    // SOLO mode: legend-click writes to selectedCrossings/Types — same URL
    // state as dropdown "Only X" / dropdown checkbox. Re-clicking the
    // currently-solo'd LI clears the narrowing (pltly emits `null`).
    if (name === null) {
      if (stackBy === "crossing") setSelectedCrossings([...CROSSINGS])
      else setSelectedTypes([...VEHICLE_TYPES])
      return
    }
    if (stackBy === "crossing") {
      const full = ABBREV_TO_CROSSING[name]
      if (full) setSelectedCrossings([full])
    } else {
      const full = ABBREV_TO_TYPE[name]
      if (full) setSelectedTypes([full])
    }
  }, [legendMode, stackBy, setSelectedCrossings, setSelectedTypes])

  const plotProps = useMemo(() => {
    if (isEZPass) {
      if (!ezpassRows) return {}
      return {
        data: ezpassTraces(ezpassSeries(ezpassRows, activeCrossings)),
        layout: {
          yaxis: { tickformat: ".0%", fixedrange: true },
          xaxis: { fixedrange: true, dtick: 1 },
        } as Partial<Layout>,
      }
    }

    if (!allRows) return {}
    const sel = { stackBy, crossings: activeCrossings, types: activeTypes }
    // Right edge = first of the month AFTER the latest data month, so the newest bar has visual room.
    const rightEdge = dataEnd(allRows)

    if (isVs2019) {
      return {
        data: vs2019Traces(vs2019Series(allRows, sel), rightEdge),
        layout: {
          yaxis: { tickformat: ".0%", fixedrange: true },
          xaxis: {
            fixedrange: true,
            dtick: "M6",
            tickformat: "%b '%y",
            tickangle: -45,
          },
        } as Partial<Layout>,
      }
    }

    const series = trafficSeries(allRows, sel)
    // The y axis fits the visible stack (a sole Lincoln would look tiny against all crossings' max).
    const stackMax = Math.max(0, ...stackTotals(series))
    const isRecent = timeRange === "recent"
    const yearNum = activeYear ? parseInt(activeYear) : null
    const traces = barTraces(series).map(trace => {
      const dates = (trace as any).x as Date[]
      const yearOpacity = yearNum
        ? dates.map(d => d.getFullYear() === yearNum ? 1 : 0.15)
        : undefined
      return {
        ...trace,
        marker: {
          ...(trace as any).marker,
          ...(yearOpacity ? { opacity: yearOpacity } : {}),
        },
      } as Data
    })

    return {
      data: traces,
      avg: { x: series[0]?.x ?? [], y: stackAvg(series) },
      layout: {
        barmode: "stack",
        yaxis: { fixedrange: true, automargin: false, autorange: false, range: [0, stackMax * 1.05] },
        xaxis: {
          fixedrange: true,
          range: [isRecent ? new Date(2019, 11, 1) : new Date(2011, 0, 1), rightEdge],
          dtick: isRecent ? "M3" : "M12",
          tickformat: isRecent ? "%b '%y" : "'%y",
          hoverformat: "%b '%y",
          tickangle: -45,
          automargin: false,
        },
        legend: { entrywidth: 80, traceorder: "reversed" } as Partial<Legend>,
      } as Partial<Layout>,
    }
  }, [allRows, ezpassRows, stackBy, timeRange, activeCrossings, activeTypes, isEZPass, isVs2019, activeYear])

  // The 12-month average over the stack (traffic only: shares of 2019 don't sum): the hovered or solo'd trace's, else
  // the visible stack's.
  const avg = plotProps.avg
  const buildLinkedTraces = useCallback((active: Data | null): Data[] => {
    if (!avg || !avg.x.length) return []
    const allDates = avg.x
    const avg12 = active ? rollingAvg((active as any).y as number[], 12) : avg.y
    const avgColor = active
      ? blendAvgColor((active as any).marker?.color ?? '#888', 0.5)
      : (isDark() ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.7)")
    return [{
      name: "12mo avg",
      x: allDates,
      y: avg12,
      type: "scatter",
      mode: "lines",
      line: { color: avgColor, width: 4 },
      hovertemplate,
      showlegend: false,
      connectgaps: false,
    } as Data]
  }, [avg])

  // Title shows only the chart type; narrowing is in the chip-style
  // `subtitleNode` so it's consistent with the by-month plot below.
  const title = trafficTitle(mode, stackBy)

  return (
    <div className="plot-container">
      <Plot
        id="traffic"
        title={title}
        subtitle={subtitleNode}
        soloMode={legendMode === "solo" ? "hide" : "fade"}
        linkedTraces={buildLinkedTraces}
        soloTrace={soloTrace}
        onSoloTraceChange={handleSoloTraceChange}
        onHoverTraceChange={setHoverTraceName}
        externalActiveTrace={stackBy === "crossing" ? externalHoverAbbrev : null}
        disableSoloDismiss
        legendRow={legendControls.legendRow}
        {...plotProps as any}
      />
      <div className="plot-toggles">
        <ToggleButtonGroup
          value={mode}
          exclusive
          size="small"
          onChange={(_, v) => { if (v) setMode(v) }}
        >
          <ToggleButton value="traffic">Traffic</ToggleButton>
          <ToggleButton value="vs2019">vs. 2019</ToggleButton>
          <ToggleButton value="ezpass">E-ZPass</ToggleButton>
        </ToggleButtonGroup>
        {!isEZPass && (
          <ToggleButtonGroup
            value={stackBy}
            exclusive
            size="small"
            onChange={(_, v) => { if (v) setStackBy(v) }}
          >
            <ToggleButton value="crossing">By Crossing</ToggleButton>
            <ToggleButton value="vehicle">By Vehicle</ToggleButton>
          </ToggleButtonGroup>
        )}
        {!isVs2019 && !isEZPass && (
          <ToggleButtonGroup
            value={timeRange}
            exclusive
            size="small"
            onChange={(_, v) => { if (v) setTimeRange(v) }}
          >
            <ToggleButton value="all">All Time</ToggleButton>
            <ToggleButton value="recent">2020–Present</ToggleButton>
          </ToggleButtonGroup>
        )}
        {legendControls.inRow}
        <MultiSelect
          label="Crossings"
          panelProps={keepPinPanel}
          items={CROSSINGS.map(c => ({ value: c, color: CROSSING_COLORS[c] }))}
          selected={activeCrossings}
          onChange={setSelectedCrossings}
          groupSections={[{ heading: "Regions", groups: REGION_GROUPS }]}
        />
        {!isEZPass && (
          <MultiSelect
            label="Vehicle Types"
            panelProps={keepPinPanel}
            items={VEHICLE_TYPES.map(t => ({ value: t, color: VEHICLE_TYPE_COLORS[t] }))}
            selected={activeTypes}
            onChange={setSelectedTypes}
          />
        )}
      </div>
    </div>
  )
}

// --- By-month plot (year traces, INFERNO) ---

function highlightTraces(data: Data[], activeTrace: string | null): Data[] {
  if (!activeTrace) return data
  return data.map(trace => {
    const isActive = trace.name === activeTrace
    if (isActive) {
      const yRaw = (trace as any).y
      const y: number[] = Array.isArray(yRaw) ? yRaw : Object.values(yRaw).filter((v): v is number => typeof v === 'number')
      return {
        ...trace,
        width: 0.25,
        zorder: 100,
        text: y.map(v => {
          if (v <= 0) return ''
          if (v >= 1_000_000) return `<b>${(v / 1_000_000).toFixed(1)}M</b>`
          return `<b>${Math.round(v / 1000)}k</b>`
        }),
        textposition: 'outside',
        textfont: { color: isDark() ? '#e4e4e4' : '#333', size: 11 },
        textangle: 0,
        constraintext: 'none',
        cliponaxis: false,
      } as Data
    }
    return { ...trace, opacity: 0.3, zorder: 1 } as Data
  })
}

function BTMonthlyPlot({
  allRows,
  crossings,
  types,
  subtitleNode,
  onActiveYearChange,
}: {
  allRows: TrafficRow[] | null | undefined
  crossings: string[]
  types: string[]
  subtitleNode: React.ReactNode
  onActiveYearChange?: (year: string | null) => void
}) {
  const dark = useDark()
  // Aggregate allRows by year + calendar month, filtered by crossings/types
  const plotData = useMemo(() => {
    if (!allRows) return null
    const years = monthlyByYear(allRows, crossings, types)
    if (years.length === 0) return null
    const minYear = years[0].year
    const maxYear = years[years.length - 1].year
    return years.map(({ year, y }) => ({
      name: String(year),
      type: "bar",
      x: MONTHS,
      y,
      marker: { color: yearColor(year, minYear, maxYear, dark) },
      hovertemplate,
    }) as Data)
  }, [allRows, crossings, types, dark])

  const [activeYear, setActiveYear] = useState<string | null>(null)

  useEffect(() => {
    onActiveYearChange?.(activeYear)
  }, [activeYear, onActiveYearChange])

  const styledData = useMemo(
    () => plotData ? highlightTraces(plotData, activeYear) : null,
    [plotData, activeYear],
  )

  return (
    <div className="plot-container">
      <Plot
        id="monthly"
        title={MONTHLY_TITLE}
        subtitle={subtitleNode}
        data={styledData ?? undefined}
        disableLegendHover
        disableSoloTrace
        onActiveTraceChange={setActiveYear}
        layout={{
          barmode: "group",
          legend: { title: undefined, entrywidth: 60 } as Partial<Legend>,
        }}
      />
    </div>
  )
}

// --- Page ---

export default function BridgeTunnel() {
  useDark()  // subscribe so the component re-renders when theme changes
  const [urlCrossings, setUrlCrossings] = useUrlState<string[]>("c", crossingsParam)
  const [urlTypes, setUrlTypes] = useUrlState<string[]>("v", vehicleTypesParam)
  // Per-dim legend-pin URL state. Coexists with `c=`/`v=`: dropdown writes to
  // Immediate local state; URL syncs on debounce
  const [selectedCrossings, setSelectedCrossingsRaw] = useState<string[]>(urlCrossings)
  const [selectedTypes, setSelectedTypesRaw] = useState<string[]>(urlTypes)
  const crossingUrlTimerRef = useRef<ReturnType<typeof setTimeout>>()
  const typeUrlTimerRef = useRef<ReturnType<typeof setTimeout>>()
  const setSelectedCrossings = useCallback((crossings: string[]) => {
    setSelectedCrossingsRaw(crossings)
    clearTimeout(crossingUrlTimerRef.current)
    crossingUrlTimerRef.current = setTimeout(() => setUrlCrossings(crossings), 300)
  }, [setUrlCrossings])
  const setSelectedTypes = useCallback((types: string[]) => {
    setSelectedTypesRaw(types)
    clearTimeout(typeUrlTimerRef.current)
    typeUrlTimerRef.current = setTimeout(() => setUrlTypes(types), 300)
  }, [setUrlTypes])
  const { data: allRows } = useAllTrafficData()
  const [activeYear, setActiveYear] = useState<string | null>(null)
  const [effective, setEffective] = useState<{ crossings: string[], types: string[] }>({
    crossings: [], types: [],
  })
  // Map-side hover (full crossing name). Lifted here so it can drive both
  // BTFlowMap's own ribbon styling AND TrafficPlot's `externalActiveTrace`
  // (which makes the bar chart bold/fade the same crossing and lets the
  // chip + BTMonthlyPlot brush via TrafficPlot's existing effective flow).
  const [mapHoverCrossing, setMapHoverCrossing] = useState<string | null>(null)
  const subtitle = btCrossingSubtitle(effective.crossings)
  const typeSuffix = btTypeSuffix(effective.types)

  // Chip-style subtitle, shared between TrafficPlot and BTMonthlyPlot so both
  // surfaces show the same narrowing UI. `×` clears that dim's selection.
  const subtitleNode: React.ReactNode = useMemo(() => {
    const badges: React.ReactNode[] = []
    if (subtitle) {
      badges.push(
        <span key="crossings" className="filter-badge">
          {subtitle}
          <span className="clear-filter" onClick={() => setSelectedCrossings([...CROSSINGS])}>&times;</span>
        </span>
      )
    }
    if (typeSuffix) {
      badges.push(
        <span key="types" className="filter-badge">
          {typeSuffix}
          <span className="clear-filter" onClick={() => setSelectedTypes([...VEHICLE_TYPES])}>&times;</span>
        </span>
      )
    }
    if (badges.length === 0) return ""
    return <>{badges}</>
  }, [subtitle, typeSuffix, setSelectedCrossings, setSelectedTypes])
  // Derive the data range from the parquet so the subtitle advances when a new month lands.
  const dataRange = useMemo(() => allRows ? dataRangeLabel(allRows) : null, [allRows])

  return <>
    <h1>PANYNJ Bridge &amp; Tunnel Traffic</h1>
    <p className="bt-subtitle" style={{ color: "#888", marginTop: "-0.5em" }}>
      Eastbound (tolled direction) vehicle counts, {dataRange ?? "2011–present"}.{" "}
      <a href="/">← PATH ridership</a>
    </p>
    <TrafficPlot
      allRows={allRows}
      selectedCrossings={selectedCrossings} setSelectedCrossings={setSelectedCrossings}
      selectedTypes={selectedTypes} setSelectedTypes={setSelectedTypes}
      activeYear={activeYear}
      subtitleNode={subtitleNode}
      externalHoverCrossing={mapHoverCrossing}
      onEffectiveChange={setEffective}
    />
    <BTMonthlyPlot
      allRows={allRows}
      crossings={effective.crossings}
      types={effective.types}
      subtitleNode={subtitleNode}
      onActiveYearChange={setActiveYear}
    />
    {allRows && (
      <BTFlowMap
        rows={allRows}
        selectedCrossings={selectedCrossings}
        setSelectedCrossings={setSelectedCrossings}
        selectedTypes={selectedTypes}
        subtitleNode={subtitleNode}
        hoverCrossing={mapHoverCrossing}
        setHoverCrossing={setMapHoverCrossing}
      />
    )}
    <div className="abp-footer">
      <p>
        Data from <a href="https://www.panynj.gov/bridges-tunnels/en/traffic---volume-information---b-t.html" target="_blank" rel="noopener">PANYNJ</a> ·
        Code <a href="https://github.com/hudcostreets/path" target="_blank" rel="noopener">on GitHub</a>
      </p>
    </div>
  </>
}
