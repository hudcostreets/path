/**
 * A station page's recovery and rank cards (`?p=c`, `?p=k`): their views (`?d`; recovery's `?rw`), canonical queries,
 * meta, and SVGs. Recovery's series come from `src/rides-view.ts` and the ranks from `src/station-view.ts`, as the
 * page's do.
 */
import { boolParam } from 'use-prms/core'
import { computeBaselines } from '../../src/baselines'
import { WEEKEND, dayTypesParam } from '../../src/dayTypes'
import { DEFAULT_EXCLUSIONS } from '../../src/plot-notes'
import { type ProcessedData, type RidesModel, ridesModel } from '../../src/rides-view'
import { si } from '../../src/si'
import {
    BASELINE_YEARS, NUM_STATIONS, RANK_TITLE, RECOVERY_SUBTITLE, RECOVERY_TITLE, type StationRanks, rankSubtitle,
    stationRanks,
} from '../../src/station-view'
import { STATION_COLORS, type StationInfo } from '../../src/stations'
import { type CardMeta, type DrawnCard, sourceLabel } from './common'
import { lastYm, ridesChart, ridesMonths, ridesSummary } from './rides'
import { card } from './svg'
import { monthIndex, monthLabel, monthTicks, timeChart } from './timeseries'

/** The recovery plot's URL state on a station page. */
export interface RecoveryParams {
    station: StationInfo
    /** The picker's day types (`?d=`). */
    dayTypes: string[]
    /** `?rw`, with both weekend days selected; else `false`. */
    splitWeekend: boolean
}

/** The rank plot's URL state on a station page. */
export interface RankParams {
    station: StationInfo
    dayTypes: string[]
}

const get = (sp: URLSearchParams, key: string) => sp.get(key) ?? undefined

export function recoveryParams(sp: URLSearchParams, station: StationInfo): RecoveryParams {
    const dayTypes = dayTypesParam.decode(get(sp, 'd'))
    return {
        station,
        dayTypes,
        splitWeekend: boolParam.decode(get(sp, 'rw')) && WEEKEND.every(d => dayTypes.includes(d)),
    }
}

export function recoveryPageQuery(p: RecoveryParams): [string, string][] {
    const pairs: [string, string | undefined][] = [
        ['d', dayTypesParam.encode(p.dayTypes)],
        ['rw', boolParam.encode(p.splitWeekend)],
    ]
    return pairs.filter((kv): kv is [string, string] => kv[1] !== undefined)
}

export function rankParams(sp: URLSearchParams, station: StationInfo): RankParams {
    return { station, dayTypes: dayTypesParam.decode(get(sp, 'd')) }
}

export function rankPageQuery(p: RankParams): [string, string][] {
    const d = dayTypesParam.encode(p.dayTypes)
    return d === undefined ? [] : [['d', d]]
}

/** The page's recovery plot: by day type, each month vs. the same calendar month's 2017–19 average, less the
 *  disruptions' station-months (`DEFAULT_EXCLUSIONS`). */
export function recoveryModel(p: RecoveryParams, data: ProcessedData): RidesModel {
    const baselines = computeBaselines(data.stations, BASELINE_YEARS, DEFAULT_EXCLUSIONS)
    return ridesModel(data, baselines, {
        metric: 'pct2019',
        groupBy: 'daytype',
        dayTypes: p.dayTypes,
        stations: [p.station.station],
        timeRange: 'recent',
        view: { splitWeekend: p.splitWeekend },
    })
}

const months = ([from, to]: [number, number]) => from === to ? monthLabel(from) : `${monthLabel(from)} – ${monthLabel(to)}`

export function recoveryMeta(p: RecoveryParams, m: RidesModel): CardMeta {
    const scope = p.station.title
    const subtitle = [scope, RECOVERY_SUBTITLE].join(' · ')
    const summary = ridesSummary({ metric: 'pct2019', groupBy: 'daytype', baselineYears: BASELINE_YEARS }, m)
    return {
        title: RECOVERY_TITLE,
        subtitle,
        ogTitle: `${RECOVERY_TITLE} · ${scope}`,
        description: [summary, `${scope} · ${months(ridesMonths(m, { groupBy: 'daytype', timeRange: 'all' }))}.`].filter(Boolean).join(' '),
    }
}

export function recoveryCard(p: RecoveryParams, data: ProcessedData): DrawnCard {
    const m = recoveryModel(p, data)
    const meta = recoveryMeta(p, m)
    const source = sourceLabel(lastYm(data.aggregate.months))
    return { svg: card({ title: meta.title, subtitle: meta.subtitle, source }, ridesChart(m, { pct: true, groupBy: 'daytype', timeRange: 'all' })), meta }
}

/** The latest month's rank and rides, and the highest and lowest ranks, each with the latest month the station held
 *  it. */
export function rankSummary({ months, ranks, rides }: StationRanks): string {
    const n = ranks.length
    if (!n) return ''
    const latest = (r: number) => {
        const i = ranks.lastIndexOf(r)
        return i === n - 1 ? 'now' : `last ${monthLabel(monthIndex(months[i]))}`
    }
    const hi = Math.min(...ranks)
    const lo = Math.max(...ranks)
    const now = `${monthLabel(monthIndex(months[n - 1]))}: #${ranks[n - 1]} of ${NUM_STATIONS} (${si(rides[n - 1])} rides).`
    return hi === lo ? now : `${now} Highest: #${hi} (${latest(hi)}); lowest: #${lo} (${latest(lo)}).`
}

export function rankMeta(p: RankParams, r: StationRanks | null): CardMeta {
    const scope = p.station.title
    const subtitle = [scope, rankSubtitle(p.dayTypes)].join(' · ')
    return {
        title: RANK_TITLE,
        subtitle,
        ogTitle: `${RANK_TITLE} · ${scope}`,
        description: [r ? rankSummary(r) : '', `${subtitle}.`].filter(Boolean).join(' '),
    }
}

/** The ranks as the page's step line (each month's rank held until the next), #1 on top. */
export function rankChart(r: StationRanks, color: string): string {
    const x = r.months.map(monthIndex)
    const lo = x[0]
    const hi = x[x.length - 1]
    return timeChart({
        kind: 'steps',
        traces: [{ name: 'Rank', color, x, y: r.ranks }],
        legend: [],
        x: { lo, hi, ticks: w => monthTicks(lo, hi, w, 16, 'year') },
        y: { ticks: Array.from({ length: NUM_STATIONS }, (_, i) => ({ v: i + 1, label: `#${i + 1}` })), lo: NUM_STATIONS + 0.5, hi: 0.5 },
    })
}

export function rankCard(p: RankParams, data: ProcessedData): DrawnCard {
    const r = stationRanks(data, p.station.station, p.dayTypes)
    const meta = rankMeta(p, r)
    const source = sourceLabel(lastYm(data.aggregate.months))
    return { svg: card({ title: meta.title, subtitle: meta.subtitle, source }, r ? rankChart(r, STATION_COLORS[p.station.station]) : ''), meta }
}
