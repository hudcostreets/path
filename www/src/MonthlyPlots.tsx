import { useQuery } from "@tanstack/react-query"
import { parquetRead } from "hyparquet"
import { MEAN_MODES, type MeanMode, meanParam, resolveMeanMode } from "pltly/core"
import { useEffect, useMemo, useState } from "react"
import { useUrlState } from "use-prms"
import { MeanSelect } from "./ModeToggle"
import {
  MONTHLY_PQT_COLUMNS, MONTH_LABELS, type MonthlyMetric, monthlyDayTypesLabel, monthlyRows, monthlySeries, monthlyTitle,
} from "./monthly-view"
import { bufferFromUrl } from "./parquet-buffer"
import { Plot, COMPACT_LEGEND, activeLabels, byMonthFigure, hovertemplate, isDark, url, useDark } from "./plot-utils"
import { yearRampParam } from "./year-color"
import { YearRamp } from "./YearRamp"
import type { Trace } from "pltly/svg"

// The active year's bars widened, over the others, with their values
const activeStyle = (trace: Trace) => ({ width: 0.25, zorder: 100, ...activeLabels(trace, isDark()) })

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

  // Each month's mean over every year (the default), each year's over a trailing window, or none (`?ma`)
  const [meansReq, setMeans] = useUrlState<MeanMode | null>("ma", meanParam)
  const means = resolveMeanMode(meansReq, MEAN_MODES)
  // The years' colors: shades of one hue (the default), a preset, or edited stops (`?mv`)
  const [ramp, setRamp] = useUrlState("mv", yearRampParam)

  const series = useMemo(
    () => allRows ? monthlySeries(allRows, { stations, dayTypes, metric }, { dark, ramp }) : null,
    [allRows, stations, dayTypes, metric, dark, ramp],
  )
  const years = useMemo(() => series?.map(s => s.year) ?? [], [series])

  const figure = useMemo(() => {
    if (!series) return null
    const bars = series.map(({ name, color, y }) => ({
      name,
      type: "bar",
      x: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      y,
      marker: { color },
      hovertemplate,
    }) as Trace)
    return byMonthFigure(bars, means, dark)
  }, [series, means, dark])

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
        activeStyle={activeStyle}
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
        <MeanSelect value={means} onChange={m => setMeans(m === MEAN_MODES[0] ? null : m)} />
        <YearRamp ramp={ramp} onChange={setRamp} years={years} dark={dark} />
      </div>
    </div>
  )
}
