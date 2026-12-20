/** The cards' data, read from R2 at the md5s this deploy's `.dvc`s name, once per isolate: `hourly.pqt`,
 *  `entries_vs_exits.pqt` (whose months also set the home page's default range), `all.pqt` (the monthly, rides,
 *  recovery and rank plots'), and `/bt`'s `bt-traffic.pqt` and `bt-ezpass.pqt`. */
import { parquetRead } from 'hyparquet'
import ALL_DVC from '../../public/all.pqt.dvc'
import BT_EZPASS_DVC from '../../public/bt-ezpass.pqt.dvc'
import BT_TRAFFIC_DVC from '../../public/bt-traffic.pqt.dvc'
import EVE_DVC from '../../public/entries_vs_exits.pqt.dvc'
import HOURLY_DVC from '../../public/hourly.pqt.dvc'
import { type EZPassRow, type TrafficRow, ezpassRows, trafficRows } from '../../src/bt-view'
import { type EvePayload, evePayload } from '../../src/eve-view'
import { hourlyRows } from '../../src/hourly-view'
import { MONTHLY_PQT_COLUMNS, type MonthlyRow, monthlyRows } from '../../src/monthly-view'
import { compressors } from '../../src/parquet-compressors'
import { type ProcessedData, processRides, ridesRows } from '../../src/rides-view'
import { dvcUrl } from './dvc'
import type { HourlyData } from './hourly'

export const HOURLY_URL = dvcUrl(HOURLY_DVC)
export const EVE_URL = dvcUrl(EVE_DVC)
export const ALL_URL = dvcUrl(ALL_DVC)
export const BT_TRAFFIC_URL = dvcUrl(BT_TRAFFIC_DVC)
export const BT_EZPASS_URL = dvcUrl(BT_EZPASS_DVC)

/** Content-addressed, so the colo may keep them as long as it likes. */
const DATA_TTL = 30 * 86400

async function readParquet(url: string, columns?: string[]): Promise<Record<string, unknown>[]> {
    const res = await fetch(url, { cf: { cacheEverything: true, cacheTtl: DATA_TTL } })
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
    const file = await res.arrayBuffer()
    const rows: Record<string, unknown>[] = []
    await parquetRead({ file, columns, rowFormat: 'object', compressors, onComplete: rs => rows.push(...rs) })
    return rows
}

/** `load`'s result, shared by the isolate's requests; a failure is forgotten, so the next request retries. */
function once<T>(load: () => Promise<T>): () => Promise<T> {
    let p: Promise<T> | null = null
    return () => {
        p ??= load().catch(e => {
            p = null
            throw e
        })
        return p
    }
}

export const loadEve = once(async (): Promise<EvePayload> => {
    const data = evePayload(await readParquet(EVE_URL))
    if (!data.all_yms.length) throw new Error(`${EVE_URL}: no months`)
    return data
})

export const loadHourly = once(async (): Promise<HourlyData> => {
    const [raw, eve] = await Promise.all([readParquet(HOURLY_URL), loadEve()])
    const yms = eve.all_yms
    return { rows: hourlyRows(raw), homeMonths: { from: yms[0], to: yms[yms.length - 1] } }
})

const loadAll = once(() => readParquet(ALL_URL, MONTHLY_PQT_COLUMNS))

export const loadMonthly = once(async (): Promise<MonthlyRow[]> => monthlyRows(await loadAll()))

export const loadRides = once(async (): Promise<ProcessedData> => processRides(ridesRows(await loadAll())))

export const loadBtTraffic = once(async (): Promise<TrafficRow[]> => trafficRows(await readParquet(BT_TRAFFIC_URL)))

export const loadBtEzpass = once(async (): Promise<EZPassRow[]> => ezpassRows(await readParquet(BT_EZPASS_URL)))
