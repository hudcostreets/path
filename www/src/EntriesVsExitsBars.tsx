import { useEffect, useMemo } from "react"
import type { Layout, Trace } from "pltly/svg"
import { useUrlState } from "use-prms"

import { Plot, isDark } from "./plot-utils"
import { YmInput } from "./YmInput"
import { DAY_TYPES, DAY_TYPE_LABELS, dayTypesParam, type DayType } from "./dayTypes"
import { useEntriesVsExits } from "./entries-vs-exits-data"
import {
  ENTRY_GREEN, EVE_TITLE, EXIT_ORANGE, RATIO_MAX, RATIO_NAME, RATIO_YELLOW,
  eveAgg, eveAxis, eveDaysLabel, eveRatio,
} from "./eve-view"
import { signedPct } from "./si"
import { Tooltip } from "./Tooltip"

const fmtInt = (n: number) => n.toLocaleString()

const chipBase: React.CSSProperties = {
  padding: '0.2em 0.6em',
  border: '1px solid #444',
  borderRadius: 999,
  fontSize: '0.85rem',
  cursor: 'pointer',
  userSelect: 'none',
  background: '#222',
  color: '#ccc',
  fontFamily: 'inherit',
}
const chipActive: React.CSSProperties = {
  ...chipBase,
  background: '#3a3a5a',
  color: '#e4e4e4',
  borderColor: '#666',
}

/** Mirror bars + gap line, with date-range + day-type filters and
 *  live system-wide totals. */
export default function EntriesVsExitsBars({
  activeStations = [],
  dateRange,
  onDateRangeChange,
  onDataDefault,
}: {
  /** Page-level station filter. Empty/full set → all stations; non-empty
   *  subset → filter to those (single = pin). */
  activeStations?: string[]
  /** Shared `(fromYm, toYm)` from parent (URL-backed). `null` = no user
   *  override; report bounds via `onDataDefault` once data loads. */
  dateRange?: [string, string] | null
  /** Picker writes back to parent's URL state. */
  onDateRangeChange?: (r: [string, string] | null) => void
  /** Called once per session with the data-derived default range. */
  onDataDefault?: (r: [string, string]) => void
} = {}) {
  const { data } = useEntriesVsExits()

  const allYms = data?.all_yms ?? []
  const [fromYm, toYm] = dateRange ?? ['', '']
  const setFromYm = (v: string) => onDateRangeChange?.([v, toYm])
  const setToYm = (v: string) => onDateRangeChange?.([fromYm, v])
  // Shared URL state with RidesPlot (param "d") — 3-value picker.
  const [activeDayTypes, setActiveDayTypes] = useUrlState<string[]>("d", dayTypesParam)

  useEffect(() => {
    if (allYms.length) onDataDefault?.([allYms[0], allYms[allYms.length - 1]])
  }, [allYms, onDataDefault])

  const agg = useMemo(() => {
    if (!data || !fromYm || !toYm) return null
    return eveAgg(data, { stations: activeStations, dayTypes: activeDayTypes, from: fromYm, to: toYm })
  }, [data, fromYm, toYm, activeDayTypes, activeStations])

  const plot = useMemo(() => {
    if (!agg) return null
    const { stations } = agg
    const names = stations.map(s => s.name)
    const entries = stations.map(s => s.entries)
    const exits = stations.map(s => s.exits)
    // Below the x-axis when exits dominate (as the orange exit bars below 0); above when entries do.
    const ratios = stations.map(s => eveRatio(s.entries, s.exits))
    const pctLabels = ratios.map(r => signedPct(r))

    const entriesTrace: Trace = {
      type: 'bar',
      name: 'Entries',
      x: names,
      y: entries,
      marker: { color: ENTRY_GREEN },
      hovertemplate: '<b>%{x}</b><br>Entries: %{y:,}<extra></extra>',
    }

    const exitsTrace: Trace = {
      type: 'bar',
      name: 'Exits',
      x: names,
      y: exits.map(e => -e),
      marker: { color: EXIT_ORANGE },
      customdata: exits,
      hovertemplate: '<b>%{x}</b><br>Exits: %{customdata:,}<extra></extra>',
    }

    const ratioTrace: Trace = {
      type: 'scatter',
      name: RATIO_NAME,
      x: names,
      y: ratios,
      yaxis: 'y2',
      mode: 'lines+markers+text' as any,
      line: { color: RATIO_YELLOW, width: 2 },
      marker: { color: RATIO_YELLOW, size: 8, line: { color: '#000', width: 1 } },
      text: pctLabels,
      textposition: 'top center',
      textfont: { color: RATIO_YELLOW, size: 11 },
      hovertemplate: '<b>%{x}</b><br>Exits/entries − 1: %{y:+.1%}<extra></extra>',
    }

    const { max: maxAbs, tickvals, ticktext } = eveAxis(stations)

    const layout: Layout = {
      barmode: 'overlay',
      xaxis: { title: { text: '' }, tickangle: -30 },
      yaxis: {
        title: { text: 'Riders (entries ↑ / exits ↓)' },
        range: [-maxAbs, maxAbs],
        tickvals,
        ticktext,
        zeroline: true,
        zerolinewidth: 1,
        zerolinecolor: isDark() ? '#888' : '#444',
      },
      yaxis2: {
        title: { text: RATIO_NAME, font: { color: RATIO_YELLOW } },
        tickformat: '+.0%',
        tickfont: { color: RATIO_YELLOW },
        overlaying: 'y',
        side: 'right',
        range: [-RATIO_MAX, RATIO_MAX],
        zeroline: false,
        showgrid: false,
      },
      legend: { orientation: 'h', x: 0.5, xanchor: 'center', y: -0.18, yanchor: 'top' },
      hovermode: 'x unified',
      margin: { l: 90, r: 90, t: 30, b: 100 },
    }
    return { data: [entriesTrace, exitsTrace, ratioTrace], layout }
  }, [agg])

  const sysSubtitle = useMemo(() => {
    if (!agg) return ' '
    const { sysEntries, sysExits, totalDays } = agg
    const ratio = eveRatio(sysEntries, sysExits)
    // Date range is shown by the picker chips immediately above — omit it
    // here rather than echoing it.
    return (
      <span>
        {eveDaysLabel(totalDays)} · system:{' '}
        <strong>{fmtInt(sysEntries)}</strong> entries ·{' '}
        <strong>{fmtInt(sysExits)}</strong> exits · gap{' '}
        <strong style={{ color: RATIO_YELLOW }}>{signedPct(ratio, 1)}</strong>
      </span>
    )
  }, [agg])

  const toggleDayType = (dt: DayType) => {
    const has = activeDayTypes.includes(dt)
    const next = has ? activeDayTypes.filter(x => x !== dt) : [...activeDayTypes, dt]
    if (next.length === 0) return  // don't allow empty selection — would zero the plot
    setActiveDayTypes(next)
  }

  const controls = (
    <div style={{ display: 'flex', gap: '1em', alignItems: 'center', flexWrap: 'wrap', margin: '0.5em 0 0.8em' }}>
      {allYms.length > 0 && (
        <span>
          <YmInput value={fromYm} onChange={setFromYm} allYms={allYms} />
          {' – '}
          <YmInput value={toYm} onChange={setToYm} allYms={allYms} />
        </span>
      )}
      <span style={{ display: 'flex', gap: '0.4em' }} className="eve-day-chips">
        {DAY_TYPES.map(dt => {
          const active = activeDayTypes.includes(dt)
          return (
            <Tooltip key={dt} content={`${active ? 'Hide' : 'Show'} ${DAY_TYPE_LABELS[dt as DayType]}s`}>
              <button
                type="button"
                aria-pressed={active}
                style={active ? chipActive : chipBase}
                onClick={() => toggleDayType(dt as DayType)}
              >
                {DAY_TYPE_LABELS[dt as DayType]}
              </button>
            </Tooltip>
          )
        })}
      </span>
    </div>
  )

  return (
    <div className="plot-container">
      {controls}
      <Plot
        id="eve-bars"
        title={EVE_TITLE}
        level={3}
        subtitle={sysSubtitle}
        data={plot?.data}
        layout={plot?.layout}
      />
    </div>
  )
}
