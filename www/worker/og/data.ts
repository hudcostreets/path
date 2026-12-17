/** The cards' data, read from R2 at the md5s this deploy's `.dvc`s name, once per isolate: `hourly.pqt`, and the
 *  months of `entries_vs_exits.pqt` (which set the home page's default range). */
import { parquetRead } from 'hyparquet'
import EVE_DVC from '../../public/entries_vs_exits.pqt.dvc'
import HOURLY_DVC from '../../public/hourly.pqt.dvc'
import { hourlyRows } from '../../src/hourly-view'
import { compressors } from '../../src/parquet-compressors'
import { dvcUrl } from './dvc'
import type { HourlyData } from './hourly'

export const HOURLY_URL = dvcUrl(HOURLY_DVC)
export const EVE_URL = dvcUrl(EVE_DVC)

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

let dataP: Promise<HourlyData> | null = null

export function loadHourly(): Promise<HourlyData> {
    dataP ??= (async () => {
        const [raw, eve] = await Promise.all([readParquet(HOURLY_URL), readParquet(EVE_URL, ['ym'])])
        const yms = eve.map(r => r['ym'] as string).sort()
        if (!yms.length) throw new Error(`${EVE_URL}: no months`)
        return { rows: hourlyRows(raw), homeMonths: { from: yms[0], to: yms[yms.length - 1] } }
    })().catch(e => {
        dataP = null
        throw e
    })
    return dataP
}
