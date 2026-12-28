import React from "react"
import { useQuery } from "@tanstack/react-query"
import { parquetRead } from "hyparquet"
import { bufferFromUrl } from "./parquet-buffer"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { Trace } from "pltly/svg"
import { MultiSelect } from "tk-multi-select"
import { keepPinPanel } from "./keep-pin"
import { boolParam, useUrlState } from "use-prms"
import { resolve as dvcResolve } from 'virtual:dvc-data'
import { type LegendMode, MEAN_MODES, type MeanMode, type PlotMode, legendModeParam, meanParam, modeParam, resolveMeanMode, resolveMode } from "pltly/core"
import { HuesButton, TIME_RANGES, Toggle } from "./Toggle"
import { CarIcon, CrossingIcon } from "./control-icons"
import { LegendModeToggle, useLegendControls } from "./LegendModeToggle"
import { Plot, COMPACT_LEGEND, blendAvgColor, byMonthFigure, hovertemplate, hovertemplatePct, isDark, useDark, yearColor } from "./plot-utils"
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
import { MeanSelect, ModeToggle } from "./ModeToggle"
import { BY_MONTH_MODES } from "./monthly-view"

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

function barTraces(series: BtSeries[]): Trace[] {
  return series.map(s => ({
    name: s.name, x: s.x, y: s.y, type: "bar", marker: { color: s.color }, hovertemplate, ...legendOnly(s),
  }) as Trace)
}

function lineTraces(series: BtSeries[]): Trace[] {
  return series.map(s => ({
    name: s.name, x: s.x, y: s.y, type: "scatter", mode: "lines", line: { color: s.color, width: 2 }, hovertemplate, ...legendOnly(s),
  }) as Trace)
}

function vs2019Traces(series: BtSeries[], baselineEnd: Date): Trace[] {
  return [
    ...series.map(s => ({
      name: s.name, x: s.x, y: s.y, type: "scatter", mode: "lines", line: { color: s.color, width: 2 },
      hovertemplate: hovertemplatePct, ...legendOnly(s),
    }) as Trace),
    {
      name: "2019 baseline",
      x: [new Date(2020, 0, 1), baselineEnd],
      y: [1, 1],
      type: "scatter",
      mode: "lines",
      line: { color: "#888", width: 1, dash: "dash" },
      showlegend: false,
      hoverinfo: "skip",
    } as Trace,
  ]
}

function ezpassTraces(series: BtSeries<number>[]): Trace[] {
  return series.map(s => ({
    name: s.name, x: s.x, y: s.y, type: "scatter", mode: "lines+markers", line: { color: s.color, width: 2 },
    marker: { color: s.color, size: 4 }, hovertemplate: hovertemplatePct, ...legendOnly(s),
  }) as Trace)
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
  // Traffic stacks or draws lines (`?bm`); shares of 2019 and E-ZPass rates don't sum, so they're lines. No grouped bars:
  // 186 months of 6 crossings would be 1px bars.
  const [plotModeReq, setPlotMode] = useUrlState<PlotMode | null>("bm", modeParam)
  const plotModes: PlotMode[] = isTraffic ? ["stack", "lines"] : ["lines"]
  const plotMode = resolveMode(plotModeReq, plotModes)
  const stacked = plotMode === "stack"
  // The legend's series: crossings or vehicle types (`?g`); E-ZPass rates are only by crossing.
  const dim: StackBy = isEZPass ? "crossing" : stackBy
  const legendControls = useLegendControls(<LegendModeToggle value={legendMode} onChange={setLegendMode} plotMode={plotMode} />)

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
    if (transientTraceName && dim === "crossing") {
      const full = ABBREV_TO_CROSSING[transientTraceName]
      if (full) return [full]
    }
    return activeCrossings
  }, [externalHoverCrossing, transientTraceName, dim, activeCrossings])
  const effectiveTypes = useMemo(() => {
    if (transientTraceName && dim === "vehicle") {
      const full = ABBREV_TO_TYPE[transientTraceName]
      if (full) return [full]
    }
    return activeTypes
  }, [transientTraceName, dim, activeTypes])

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
    if (dim === "crossing") {
      return selectedCrossings.length === 1
        ? CROSSING_ABBREV[selectedCrossings[0]] ?? null
        : null
    }
    return selectedTypes.length === 1
      ? VEHICLE_TYPE_ABBREV[selectedTypes[0]] ?? null
      : null
  }, [legendMode, dim, selectedCrossings, selectedTypes, activeTraceName])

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
      if (dim === "crossing") setSelectedCrossings([...CROSSINGS])
      else setSelectedTypes([...VEHICLE_TYPES])
      return
    }
    if (dim === "crossing") {
      const full = ABBREV_TO_CROSSING[name]
      if (full) setSelectedCrossings([full])
    } else {
      const full = ABBREV_TO_TYPE[name]
      if (full) setSelectedTypes([full])
    }
  }, [legendMode, dim, setSelectedCrossings, setSelectedTypes])

  const plotProps = useMemo(() => {
    if (isEZPass) {
      if (!ezpassRows) return {}
      return {
        data: ezpassTraces(ezpassSeries(ezpassRows, activeCrossings)),
        layout: {
          yaxis: { tickformat: ".0%", fixedrange: true },
          xaxis: { fixedrange: true, dtick: 1 },
          legend: COMPACT_LEGEND,
        },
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
          legend: COMPACT_LEGEND,
        },
      }
    }

    const series = trafficSeries(allRows, sel)
    // The y axis fits the visible stack, or lines (a sole Lincoln would look tiny against all crossings' max).
    const yMax = stacked
      ? Math.max(0, ...stackTotals(series))
      : Math.max(0, ...series.filter(s => s.visible).flatMap(s => s.y.filter((v): v is number => v !== null)))
    const isRecent = timeRange === "recent"
    const yearNum = activeYear ? parseInt(activeYear) : null
    const traces = stacked ? barTraces(series).map(trace => {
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
      } as Trace
    }) : lineTraces(series)

    return {
      data: traces,
      avg: { x: series[0]?.x ?? [], y: stacked ? stackAvg(series) : null },
      layout: {
        ...(stacked ? { barmode: "stack" as const } : {}),
        yaxis: { fixedrange: true, automargin: false, autorange: false, range: [0, yMax * 1.05] },
        xaxis: {
          fixedrange: true,
          range: [isRecent ? new Date(2019, 11, 1) : new Date(2011, 0, 1), rightEdge],
          dtick: isRecent ? "M3" : "M12",
          tickformat: isRecent ? "%b '%y" : "'%y",
          hoverformat: "%b '%y",
          tickangle: -45,
          automargin: false,
        },
        legend: { ...COMPACT_LEGEND, traceorder: "reversed" },
      },
    }
  }, [allRows, ezpassRows, stackBy, timeRange, activeCrossings, activeTypes, isEZPass, isVs2019, activeYear, stacked])

  // The 12-month average (traffic only: shares of 2019 don't sum): the hovered or solo'd trace's, else, stacked, the
  // visible stack's.
  const avg = plotProps.avg
  const buildLinkedTraces = useCallback((active: Trace | null): Trace[] => {
    if (!avg || !avg.x.length) return []
    if (!active && !avg.y) return []
    const allDates = avg.x
    const avg12 = active ? rollingAvg((active as any).y as number[], 12) : avg.y!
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
    } as Trace]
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
        externalActiveTrace={dim === "crossing" ? externalHoverAbbrev : null}
        disableSoloDismiss
        legendRow={legendControls.legendRow}
        {...plotProps as any}
      />
      {legendControls.belowPlot}
      <div className="plot-toggles">
        <Toggle aria-label="Metric" value={mode} onChange={setMode} options={[
          { value: "traffic", label: "Traffic" },
          { value: "vs2019", label: "vs. 2019" },
          { value: "ezpass", label: "E-ZPass" },
        ]} />
        {!isEZPass && (
          <Toggle aria-label="Group by" value={stackBy} onChange={setStackBy} options={[
            { value: "crossing", label: "By Crossing", icon: <CrossingIcon /> },
            { value: "vehicle", label: "By Vehicle", icon: <CarIcon /> },
          ]} />
        )}
        {!isVs2019 && !isEZPass && (
          <Toggle aria-label="Time range" value={timeRange} onChange={setTimeRange} options={TIME_RANGES} />
        )}
        {plotModes.length > 1 && <ModeToggle modes={plotModes} value={plotMode} onChange={setPlotMode} />}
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

function highlightTraces(data: Trace[], activeTrace: string | null, mode: PlotMode): Trace[] {
  if (!activeTrace) return data
  return data.map(trace => {
    const isActive = trace.name === activeTrace
    if (isActive) {
      const yRaw = (trace as any).y
      const y: number[] = Array.isArray(yRaw) ? yRaw : Object.values(yRaw).filter((v): v is number => typeof v === 'number')
      const text = y.map(v => {
        if (v <= 0) return ''
        if (v >= 1_000_000) return `<b>${(v / 1_000_000).toFixed(1)}M</b>`
        return `<b>${Math.round(v / 1000)}k</b>`
      })
      const textfont = { color: isDark() ? '#e4e4e4' : '#333', size: 11 }
      if (mode === "lines") {
        const { line, marker } = trace as any
        return {
          ...trace, zorder: 100, line: { ...line, width: 4 }, marker: { ...marker, size: 7 },
          mode: 'lines+markers+text', text, textposition: 'top center', textfont, cliponaxis: false,
        } as Trace
      }
      return {
        ...trace,
        width: 0.25,
        zorder: 100,
        text,
        textposition: 'outside',
        textfont,
        textangle: 0,
        constraintext: 'none',
        cliponaxis: false,
      } as Trace
    }
    // The months' mean (no legend item) stays as it is
    if (trace.showlegend === false) return trace
    return { ...trace, opacity: 0.3, zorder: 1 } as Trace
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
  // Grouped bars or a line per year (`?mm`)
  const [modeReq, setMode] = useUrlState<PlotMode | null>("mm", modeParam)
  const mode = resolveMode(modeReq, BY_MONTH_MODES)
  // Each month's mean over every year (the default), each year's over a trailing window, or none (`?ma`)
  const [meansReq, setMeans] = useUrlState<MeanMode | null>("ma", meanParam)
  const means = resolveMeanMode(meansReq, MEAN_MODES)
  // The years in shades of one hue (the default), or a hue each (`?mv`)
  const [hues, setHues] = useUrlState<boolean>("mv", boolParam)
  // Aggregate allRows by year + calendar month, filtered by crossings/types
  const figure = useMemo(() => {
    if (!allRows) return null
    const years = monthlyByYear(allRows, crossings, types)
    if (years.length === 0) return null
    const minYear = years[0].year
    const maxYear = years[years.length - 1].year
    const bars = years.map(({ year, y }) => ({
      name: String(year),
      type: "bar",
      x: MONTHS,
      y,
      marker: { color: yearColor(year, minYear, maxYear, dark, hues) },
      hovertemplate,
    }) as Trace)
    return byMonthFigure(bars, mode, means, dark)
  }, [allRows, crossings, types, dark, hues, mode, means])

  const [activeYear, setActiveYear] = useState<string | null>(null)

  useEffect(() => {
    onActiveYearChange?.(activeYear)
  }, [activeYear, onActiveYearChange])

  const styledData = useMemo(
    () => figure ? highlightTraces(figure.data, activeYear, mode) : null,
    [figure, activeYear, mode],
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
          ...figure?.layout,
          legend: COMPACT_LEGEND,
        }}
      />
      <div className="plot-toggles">
        <ModeToggle modes={BY_MONTH_MODES} value={mode} onChange={setMode} />
        <MeanSelect value={means} onChange={m => setMeans(m === MEAN_MODES[0] ? null : m)} />
        <HuesButton pressed={hues} onChange={setHues} />
      </div>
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
