import { useQuery } from "@tanstack/react-query"
import { parquetRead } from "hyparquet"
import { bufferFromUrl } from "./parquet-buffer"
import { resolve as dvcResolve } from "virtual:dvc-data"
import { compressors } from "./parquet-compressors"
import { type EvePayload, evePayload } from "./eve-view"

// `entries_vs_exits.pqt`, fetched once per session via `useEntriesVsExits()`; both `EntriesVsExitsBars` and
// `HourlyPlot` read from it (day counts + per-station monthly averages). Its shape and shaping are DOM-free
// (`eve-view.ts`), shared with the Worker's card.

export type { EvePayload, MonthEntry, RawDayType, StationMonthRow } from "./eve-view"
export { dayCountsInRange } from "./eve-view"

/** Fetch `entries_vs_exits.pqt`, rebuild the nested `EvePayload` shape once, and
 *  share it across all consumers via react-query's `['entries-vs-exits']` key. */
export function useEntriesVsExits() {
  return useQuery<EvePayload>({
    queryKey: ['entries-vs-exits'],
    refetchOnWindowFocus: false,
    refetchInterval: false,
    queryFn: async () => {
      const file = await bufferFromUrl(dvcResolve('entries_vs_exits.pqt'))
      const raw: Record<string, unknown>[] = []
      await parquetRead({ file, rowFormat: 'object', compressors, onComplete: rows => raw.push(...rows) })
      return evePayload(raw)
    },
  })
}
