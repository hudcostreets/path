/** Shared day-type model + URL param (`?d=`), for every plot's day-type picker: weekday, Saturday, Sunday, holiday,
 *  with Weekend (Saturday + Sunday) as a group. */
import type { Param } from "use-prms"

export const DAY_TYPES = ["weekday", "saturday", "sunday", "holiday"] as const
export type DayType = typeof DAY_TYPES[number]
export const WEEKEND = ["saturday", "sunday"] as const

// Use `Record<string, string>` (not `Record<DayType, string>`) so callers can
// index with arbitrary strings (e.g. user input, trace names) without TS noise.
export const DAY_TYPE_LABELS: Record<string, string> = {
  weekday: "Weekday",
  saturday: "Saturday",
  sunday: "Sunday",
  holiday: "Holiday",
  weekend: "Weekend",
}

export const DAY_TYPE_FROM_LABEL: Record<string, string> = Object.fromEntries(
  Object.entries(DAY_TYPE_LABELS).map(([k, v]) => [v, k])
)

/** A column of the monthly data (`all.pqt`'s `avg weekend`, …): a day type, or Saturday and Sunday together. */
export type DayCol = DayType | "weekend"
export const DAY_COLS: DayCol[] = ["weekday", "weekend", "saturday", "sunday", "holiday"]
/** The day types a column covers. */
export const DAY_COL_DAYS: Record<DayCol, readonly DayType[]> = {
  weekday: ["weekday"], weekend: WEEKEND, saturday: ["saturday"], sunday: ["sunday"], holiday: ["holiday"],
}

/** A column of the monthly data, per metric: `avg_weekend`, `total_saturday`, …. */
export type MetricDayTypeCol = `${"avg" | "total"}_${DayCol}`

export function colName(metric: "avg" | "total", dayType: string): MetricDayTypeCol {
  return `${metric}_${dayType}` as MetricDayTypeCol
}

/** The monthly data's columns: avg / total rides per day type, and per weekend day (`weekend`). */
export const MONTHLY_COLS: MetricDayTypeCol[] = (["avg", "total"] as const).flatMap(m => DAY_COLS.map(d => colName(m, d)))

const PQT_DAY: Record<DayCol, string> = { weekday: "weekday", saturday: "sat", sunday: "sun", weekend: "weekend", holiday: "holiday" }
/** A column's name in `all.pqt` ("avg sat", "total weekend"). */
export function monthlyPqtCol(col: MetricDayTypeCol): string {
  const [metric, day] = col.split("_") as ["avg" | "total", DayCol]
  return `${metric} ${PQT_DAY[day]}`
}

/** The columns a selection reads, in order: Saturday and Sunday read as `weekend` when both are selected, unless
 *  `split`. Its averages are per weekend day (`avg weekend` ≈ the mean of `avg sat` and `avg sun`), so summing
 *  across day types keeps the merged meaning. */
export function dayCols(selected: readonly string[], split = false): DayCol[] {
  const both = WEEKEND.every(d => selected.includes(d))
  return DAY_TYPES.flatMap((d): DayCol[] => {
    if (!selected.includes(d)) return []
    if (both && !split) return d === "saturday" ? ["weekend"] : d === "sunday" ? [] : [d]
    return [d]
  })
}

/** A selection's label: "Weekday, Weekend", "Weekday, Saturday", …. */
export function dayTypesLabel(selected: readonly string[]): string {
  return dayCols(selected).map(c => DAY_TYPE_LABELS[c]).join(", ")
}

/** `e` is Saturday and Sunday together (as older links wrote Weekend). */
const DAY_TYPE_CODES: Record<DayType, string> = {
  weekday: "w",
  saturday: "s",
  sunday: "u",
  holiday: "h",
}
const WEEKEND_CODE = "e"

const CODE_TO_DAY_TYPE: Record<string, DayType> = Object.fromEntries(
  Object.entries(DAY_TYPE_CODES).map(([k, v]) => [v, k as DayType])
)

/** `?d=`'s default (no param): Weekday and Weekend (Saturday, Sunday); not Holiday. */
export const DEFAULT_DAY_TYPES: readonly DayType[] = ["weekday", "saturday", "sunday"]

export const dayTypesParam: Param<string[]> = {
  encode(types: string[]): string | undefined {
    if (types.length === DEFAULT_DAY_TYPES.length && DEFAULT_DAY_TYPES.every(d => types.includes(d))) return undefined
    if (types.length === 0) return ''
    return dayCols(types).map(c => c === "weekend" ? WEEKEND_CODE : DAY_TYPE_CODES[c]).join('')
  },
  decode(encoded: string | undefined): string[] {
    if (encoded === undefined) return [...DEFAULT_DAY_TYPES]
    if (encoded === '') return []
    const types = encoded.split('').flatMap((c): readonly DayType[] => c === WEEKEND_CODE ? WEEKEND : CODE_TO_DAY_TYPE[c] ? [CODE_TO_DAY_TYPE[c]] : [])
    return DAY_TYPES.filter(d => types.includes(d))
  },
}
