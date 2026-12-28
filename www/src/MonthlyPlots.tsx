import { useQuery } from "@tanstack/react-query"
import { parquetRead } from "hyparquet"
import { MEAN_MODES, type MeanMode, type PlotMode, meanParam, modeParam, resolveMeanMode, resolveMode } from "pltly/core"
import { useEffect, useMemo, useState } from "react"
import { boolParam, useUrlState } from "use-prms"
import { MeanSelect, ModeToggle } from "./ModeToggle"
import {
  BY_MONTH_MODES, MONTHLY_PQT_COLUMNS, MONTH_LABELS, type MonthlyMetric,
  monthlyDayTypesLabel, monthlyRows, monthlySeries, monthlyTitle,
} from "./monthly-view"
import { bufferFromUrl } from "./parquet-buffer"
import { Plot, COMPACT_LEGEND, byMonthFigure, hovertemplate, isDark, url, useDark } from "./plot-utils"
import { HuesButton } from "./Toggle"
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
  const style = useMemo(() => activeStyle(mode), [mode])
  // Each month's mean over every year (the default), each year's over a trailing window, or none (`?ma`)
  const [meansReq, setMeans] = useUrlState<MeanMode | null>("ma", meanParam)
  const means = resolveMeanMode(meansReq, MEAN_MODES)
  // The years in shades of one hue (the default), or a hue each (`?mv`)
  const [hues, setHues] = useUrlState<boolean>("mv", boolParam)

  const figure = useMemo(() => {
    if (!allRows) return null
    const bars = monthlySeries(allRows, { stations, dayTypes, metric }, { dark, hues }).map(({ name, color, y }) => ({
      name,
      type: "bar",
      x: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      y,
      marker: { color },
      hovertemplate,
    }) as Trace)
    return byMonthFigure(bars, mode, means, dark)
  }, [allRows, stations, dayTypes, metric, dark, hues, mode, means])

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
        data={figure?.data}
        onActiveTraceChange={setActiveYear}
        activeStyle={style}
        layout={{
          ...figure?.layout,
          xaxis: {
            tickmode: "array" as const,
            tickvals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
            ticktext: MONTH_LABELS,
          },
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
