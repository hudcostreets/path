import { useQuery } from "@tanstack/react-query"
import { parquetRead } from "hyparquet"
import { bufferFromUrl } from "./parquet-buffer"
import { useEffect, useMemo, useState } from "react"
import { Data, Legend } from "plotly.js"
import { DAY_TYPES, DAY_TYPE_LABELS, MONTHLY_COLS, colName, dayCols, monthlyPqtCol, type MetricDayTypeCol } from "./dayTypes"
import { Plot, hovertemplate, isDark, url, useDark, yearColor } from "./plot-utils"

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

type MonthlyRow = { station: string, year: number, cal_month: number } & Record<MetricDayTypeCol, number>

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
  metric?: "avg" | "total"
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
        columns: ['month', 'station', ...MONTHLY_COLS.map(monthlyPqtCol)],
        rowFormat: 'object',
        onComplete: data => raw.push(...data),
      })
      return raw.map(r => {
        const month = r['month'] as string
        return {
          station: r['station'] as string,
          year: parseInt(month.substring(0, 4)),
          cal_month: parseInt(month.substring(5, 7)),
          ...Object.fromEntries(MONTHLY_COLS.map(c => [c, (r[monthlyPqtCol(c)] as number) || 0])) as Record<MetricDayTypeCol, number>,
        }
      })
    },
  })

  const plotData = useMemo(() => {
    if (!allRows) return null
    const allStations = [...new Set(allRows.map(r => r.station))]
    const activeStations = stations.length > 0 ? stations : allStations
    const filtered = allRows.filter(r => activeStations.includes(r.station))

    // Sum across selected day types for each (year, cal_month)
    const sums = new Map<string, number>()
    for (const r of filtered) {
      const key = `${r.year}-${r.cal_month}`
      let val = 0
      for (const c of dayCols(dayTypes)) {
        val += r[colName(metric, c)]
      }
      sums.set(key, (sums.get(key) ?? 0) + val)
    }

    const years = [...new Set(filtered.map(r => r.year))].sort()
    const minYear = Math.min(...years)
    const maxYear = Math.max(...years)

    const data: Data[] = years.map(year => {
      const ys = Array.from({ length: 12 }, (_, i) => sums.get(`${year}-${i + 1}`) ?? 0)
      if (ys.every(v => v === 0)) return null
      const color = yearColor(year, minYear, maxYear, dark)
      return {
        name: String(year),
        type: "bar",
        x: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        y: ys,
        marker: { color },
        hovertemplate,
      } as Data
    }).filter((d): d is Data => d !== null)

    return data
  }, [allRows, stations, dayTypes, metric, dark])

  const [activeYear, setActiveYear] = useState<string | null>(null)

  useEffect(() => {
    onActiveYearChange?.(activeYear)
  }, [activeYear, onActiveYearChange])

  // "Weekday + Weekend (excl. holiday)": what's summed, and what isn't, when that's one column.
  const excluded = dayCols(DAY_TYPES.filter(d => !dayTypes.includes(d)))
  const included = dayCols(dayTypes).map(c => DAY_TYPE_LABELS[c]).join(" + ")
  const dayTypeSubtitle = excluded.length === 0
    ? ""
    : excluded.length === 1
      ? `${included} (excl. ${DAY_TYPE_LABELS[excluded[0]].toLowerCase()})`
      : included
  const titleText = metric === "avg" ? "Avg daily rides by month" : "Rides by month"

  const fullSubtitle = [subtitle, dayTypeSubtitle].filter(Boolean).join(" · ")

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
