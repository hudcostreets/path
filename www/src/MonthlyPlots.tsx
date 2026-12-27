import { useQuery } from "@tanstack/react-query"
import { parquetRead } from "hyparquet"
import { type PlotMode, modeParam, resolveMode } from "pltly/core"
import { useEffect, useMemo, useState } from "react"
import { useUrlState } from "use-prms"
import { useLegendControls } from "./LegendModeToggle"
import { ModeToggle } from "./ModeToggle"
import {
  MONTHLY_PQT_COLUMNS, MONTH_LABELS, type MonthlyMetric,
  monthlyDayTypesLabel, monthlyRows, monthlySeries, monthlyTitle,
} from "./monthly-view"
import { bufferFromUrl } from "./parquet-buffer"
import { BY_MONTH_MODES, Plot, COMPACT_LEGEND, barsAsLine, hovertemplate, isDark, url, useDark } from "./plot-utils"
import type { Trace } from "pltly/svg"

// The active year's styling (its bars narrowed, or its line widened, with
// their values) — applied by pltly via grouped `Plotly.restyle` (no
// `Plotly.react` round-trip), so width/text/zorder change in the same frame
// as pltly's fade rather than one render later. Kept minimal: `cliponaxis`,
// `textangle`, `constraintext` were dropped because they trigger plot-wide
// re-clip/relayout passes (visible hover lag on this plot, not on crashes'
// FBM which uses the same 5-attr shape).
const activeStyle = (mode: PlotMode) => (trace: Trace) => {
  const y: number[] = Array.isArray((trace as any).y) ? (trace as any).y : []
  const text = y.map(v => v > 0 ? `<b>${Math.round(v / 1000)}k</b>` : '')
  const textfont = { color: isDark() ? '#e4e4e4' : '#333', size: 14 }
  return mode === 'lines'
    ? { zorder: 100, line: { width: 4 }, marker: { size: 7 }, mode: 'lines+markers+text', text, textposition: 'top center', textfont }
    : { width: 0.25, zorder: 100, text, textposition: 'outside', textfont }
}

export default function MonthlyPlots({ stations, dayTypes, metric = "avg", subtitle, onActiveYearChange }: {
  stations: string[]
  dayTypes: string[]
  metric?: MonthlyMetric
  subtitle: string
  onActiveYearChange?: (year: string | null) => void
}) {
  const dark = useDark()
  const { data: allRows } = useQuery({
    queryKey: ['monthly-by-station', url],
    refetchOnWindowFocus: false,
    refetchInterval: false,
    queryFn: async () => {
      const file = await bufferFromUrl(url)
      const raw: Record<string, unknown>[] = []
      await parquetRead({
        file,
        columns: MONTHLY_PQT_COLUMNS,
        rowFormat: 'object',
        onComplete: data => raw.push(...data),
      })
      return monthlyRows(raw)
    },
  })

  // Grouped bars or a line per year (`?mm`)
  const [modeReq, setMode] = useUrlState<PlotMode | null>("mm", modeParam)
  const mode = resolveMode(modeReq, BY_MONTH_MODES)
  const legendControls = useLegendControls([
    <ModeToggle key="mode" modes={BY_MONTH_MODES} value={mode} onChange={setMode} />,
  ])
  const style = useMemo(() => activeStyle(mode), [mode])

  const plotData = useMemo(() => {
    if (!allRows) return null
    const bars = monthlySeries(allRows, { stations, dayTypes, metric }, { dark }).map(({ name, color, y }) => ({
      name,
      type: "bar",
      x: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      y,
      marker: { color },
      hovertemplate,
    }) as Trace)
    return mode === "lines" ? bars.map(barsAsLine) : bars
  }, [allRows, stations, dayTypes, metric, dark, mode])

  const [activeYear, setActiveYear] = useState<string | null>(null)

  useEffect(() => {
    onActiveYearChange?.(activeYear)
  }, [activeYear, onActiveYearChange])

  const titleText = monthlyTitle(metric)

  const fullSubtitle = [subtitle, monthlyDayTypesLabel(dayTypes)].filter(Boolean).join(" · ")

  return (
    <div className="plot-container">
      <Plot
        id="monthly"
        title={titleText}
        subtitle={fullSubtitle}
        data={plotData ?? undefined}
        onActiveTraceChange={setActiveYear}
        activeStyle={style}
        legendRow={legendControls.legendRow}
        layout={{
          ...(mode === "group" ? { barmode: "group" as const } : {}),
          xaxis: {
            tickmode: "array" as const,
            tickvals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
            ticktext: MONTH_LABELS,
          },
          legend: COMPACT_LEGEND,
        }}
      />
      {legendControls.inRow && <div className="plot-toggles">{legendControls.inRow}</div>}
    </div>
  )
}
