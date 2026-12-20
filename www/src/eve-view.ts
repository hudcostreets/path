/** The entries-vs-exits bars' view: `entries_vs_exits.pqt`'s payload, and a range's and day types' per-station totals,
 *  ratios and axis. DOM-free: `EntriesVsExitsBars` plots these, and the Worker draws the same totals as the section's
 *  OG card (`worker/og/eve.ts`), so the card can't disagree with the plot. */
import { niceStep } from "./nice-step"
import { STATIONS, toShortName } from "./stations"

export type RawDayType = 'weekday' | 'saturday' | 'sunday' | 'holiday'
export const RAW_DAY_TYPES: readonly RawDayType[] = ['weekday', 'saturday', 'sunday', 'holiday']

export type StationMonthRow = {
  name: string
  by_day_type: Record<RawDayType, { avg_entries: number, avg_exits: number }>
}

export type MonthEntry = {
  days: Record<RawDayType, number>
  stations: StationMonthRow[]
}

export type EvePayload = {
  all_yms: string[]
  months: Record<string, MonthEntry>
}

/** `entries_vs_exits.pqt`'s rows (as hyparquet objects) → the nested payload: per month, its day counts and each
 *  station's average entries and exits per day type. */
export function evePayload(raw: Record<string, unknown>[]): EvePayload {
  const months: Record<string, MonthEntry> = {}
  const ymSet = new Set<string>()
  for (const r of raw) {
    const ym = r['ym'] as string
    const name = r['station'] as string
    ymSet.add(ym)
    let m = months[ym]
    if (!m) {
      m = {
        days: {
          weekday: Number(r['weekday_days']),
          saturday: Number(r['saturday_days']),
          sunday: Number(r['sunday_days']),
          holiday: Number(r['holiday_days']),
        },
        stations: [],
      }
      months[ym] = m
    }
    m.stations.push({
      name,
      by_day_type: {
        weekday: { avg_entries: Number(r['weekday_entries']), avg_exits: Number(r['weekday_exits']) },
        saturday: { avg_entries: Number(r['saturday_entries']), avg_exits: Number(r['saturday_exits']) },
        sunday: { avg_entries: Number(r['sunday_entries']), avg_exits: Number(r['sunday_exits']) },
        holiday: { avg_entries: Number(r['holiday_entries']), avg_exits: Number(r['holiday_exits']) },
      },
    })
  }
  return { all_yms: Array.from(ymSet).sort(), months }
}

/** Sum day counts (weekday / sat / sun / holiday) across `[fromYm, toYm]`
 *  inclusive. Returns zeroes if the payload isn't loaded yet. */
export function dayCountsInRange(
  payload: EvePayload | undefined,
  fromYm: string,
  toYm: string,
): Record<RawDayType, number> {
  const totals: Record<RawDayType, number> = { weekday: 0, saturday: 0, sunday: 0, holiday: 0 }
  if (!payload || !fromYm || !toYm) return totals
  for (const ym of payload.all_yms) {
    if (ym < fromYm || ym > toYm) continue
    const d = payload.months[ym]?.days
    if (!d) continue
    totals.weekday += d.weekday
    totals.saturday += d.saturday
    totals.sunday += d.sunday
    totals.holiday += d.holiday
  }
  return totals
}

export const EVE_TITLE = "Entry vs. Exit disparity, by station"
export const ENTRY_GREEN = '#2e7d32'
export const EXIT_ORANGE = '#ef6c00'
export const RATIO_YELLOW = '#fbc02d'
export const RATIO_NAME = '1 − exits/entries'
/** The ratio axis's fixed range, ±. */
export const RATIO_MAX = 0.6

export interface EveView {
  /** The page's station filter (`?s=`, canonical names); empty or every station: no filter. */
  stations: string[]
  /** The picker's day types (`?d=`). */
  dayTypes: string[]
  /** The range, "YYYY-MM", inclusive. */
  from: string
  to: string
}

export interface EveStation {
  /** As the data names it ("Christopher St."). */
  name: string
  entries: number
  exits: number
}

export interface EveAgg {
  /** Busiest (entries + exits) first, narrowed to the filter. */
  stations: EveStation[]
  sysEntries: number
  sysExits: number
  totalDays: Record<RawDayType, number>
  /** The data's months in the range. */
  selectedYms: string[]
}

/** The stations a page filter narrows the bars to (the data's names); `null` for none (empty, or every station). */
export function eveStationFilter(stations: string[]): string[] | null {
  return stations.length > 0 && stations.length < STATIONS.length ? stations.map(s => toShortName(s)!) : null
}

/** Each station's entries and exits over the view's months and day types (each day type's average × its days), and
 *  the system's. */
export function eveAgg(data: EvePayload, { stations: active, dayTypes, from, to }: EveView): EveAgg {
  const rawTypes = dayTypes as RawDayType[]
  const totalsByStation = new Map<string, { entries: number, exits: number }>()
  const totalDays: Record<RawDayType, number> = { weekday: 0, saturday: 0, sunday: 0, holiday: 0 }
  const selectedYms = data.all_yms.filter(ym => ym >= from && ym <= to)
  for (const ym of selectedYms) {
    const m = data.months[ym]
    for (const dt of rawTypes) totalDays[dt] += m.days[dt]
    for (const s of m.stations) {
      const cur = totalsByStation.get(s.name) ?? { entries: 0, exits: 0 }
      for (const dt of rawTypes) {
        cur.entries += s.by_day_type[dt].avg_entries * m.days[dt]
        cur.exits += s.by_day_type[dt].avg_exits * m.days[dt]
      }
      totalsByStation.set(s.name, cur)
    }
  }
  const allStations = Array.from(totalsByStation.entries())
    .map(([name, v]) => ({ name, ...v }))
    .sort((a, b) => (b.entries + b.exits) - (a.entries + a.exits))
  const filter = eveStationFilter(active)
  const shown = filter ? allStations.filter(s => filter.includes(s.name)) : allStations
  const sysEntries = shown.reduce((s, r) => s + r.entries, 0)
  const sysExits = shown.reduce((s, r) => s + r.exits, 0)
  return { stations: shown, sysEntries, sysExits, totalDays, selectedYms }
}

/** 1 − exits/entries: positive where entries dominate (the bars above 0), negative where exits do; 0 without
 *  entries. */
export function eveRatio(entries: number, exits: number): number {
  return entries > 0 ? 1 - exits / entries : 0
}

/** The value axis's tick labels: "18M" (whole millions without a decimal, "2.5M" with), "350k". */
export function eveTickLabel(n: number): string {
  if (n >= 1e6) {
    const m = n / 1e6
    return `${m % 1 === 0 ? m.toFixed(0) : m.toFixed(1)}M`
  }
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)}k`
  return `${n}`
}

export interface EveAxis {
  /** The axis runs ±`max`: 10% past the largest bar. */
  max: number
  tickvals: number[]
  ticktext: string[]
}

/** The value axis, symmetric about 0 so entries (up) and exits (down) read at one scale: about 4 ticks a side, so it
 *  stays uncluttered whether the range totals ~5M (a month) or ~100M (ten years). */
export function eveAxis(stations: EveStation[]): EveAxis {
  const max = Math.max(...stations.map(s => s.entries), ...stations.map(s => s.exits), 1) * 1.1
  const step = niceStep(max / 4)
  const tickvals: number[] = []
  for (let v = -Math.floor(max / step) * step; v <= max; v += step) tickvals.push(v)
  return { max, tickvals, ticktext: tickvals.map(v => eveTickLabel(Math.abs(v))) }
}

const DAY_SHORT: Record<RawDayType, string> = { weekday: 'wkdy', saturday: 'Sat', sunday: 'Sun', holiday: 'hol' }

/** "1766 days (1244 wkdy + 261 Sat + 261 Sun)": the days the totals cover. */
export function eveDaysLabel(totalDays: Record<RawDayType, number>): string {
  const total = RAW_DAY_TYPES.reduce((n, dt) => n + totalDays[dt], 0)
  const parts = RAW_DAY_TYPES.filter(dt => totalDays[dt] > 0).map(dt => `${totalDays[dt]} ${DAY_SHORT[dt]}`)
  return `${total} days (${parts.join(' + ')})`
}
