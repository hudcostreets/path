import { useQuery } from "@tanstack/react-query"
import { parquetRead } from "hyparquet"
import { bufferFromUrl } from "./parquet-buffer"
import { useEffect, useMemo, useState } from "react"
import { Data, Legend } from "plotly.js"
import { Plot, hovertemplate, isDark, url, useDark } from "./plot-utils"
import {
  MONTHLY_PQT_COLUMNS, MONTH_LABELS, type MonthlyMetric,
  monthlyDayTypesLabel, monthlyRows, monthlySeries, monthlyTitle,
} from "./monthly-view"

// Active-bar styling — applied by pltly via grouped `Plotly.restyle` (no
// `Plotly.react` round-trip), so width/text/zorder change in the same frame
// as pltly's fade rather than one render later. Kept minimal: `cliponaxis`,
// `textangle`, `constraintext` were dropped because they trigger plot-wide
// re-clip/relayout passes (visible hover lag on this plot, not on crashes'
// FBM which uses the same 5-attr shape).
const activeStyle = (trace: Data) => {
  const y: number[] = Array.isArray((trace as any).y) ? (trace as any).y : []
  return {
    width: 0.25,
    zorder: 100,
    text: y.map(v => v > 0 ? `<b>${Math.round(v / 1000)}k</b>` : ''),
    textposition: 'outside',
    textfont: { color: isDark() ? '#e4e4e4' : '#333', size: 14 },
  }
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

  const plotData = useMemo(() => {
    if (!allRows) return null
    return monthlySeries(allRows, { stations, dayTypes, metric }, { dark }).map(({ name, color, y }) => ({
      name,
      type: "bar",
      x: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      y,
      marker: { color },
      hovertemplate,
    }) as Data)
  }, [allRows, stations, dayTypes, metric, dark])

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
        activeStyle={activeStyle}
        layout={{
          barmode: "group",
          xaxis: {
            tickmode: "array" as const,
            tickvals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
            ticktext: MONTH_LABELS,
          },
          legend: { entrywidth: 60 } as Partial<Legend>,
        }}
      />
    </div>
  )
}
