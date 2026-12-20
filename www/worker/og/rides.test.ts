import { describe, expect, it } from 'vitest'
import { processRides, ridesRows } from '../../src/rides-view'
import { STATIONS, type StationInfo, stationInfo } from '../../src/stations'
import { type RidesParams, ridesCardModel, ridesMeta, ridesMonths, ridesParams, ridesXRange } from './rides'
import {
    rankMeta, rankPageQuery, rankParams, recoveryMeta, recoveryModel, recoveryPageQuery, recoveryParams,
} from './station'
import { stationRanks } from '../../src/station-view'
import { dayIndex } from './timeseries'

/** `all.pqt`'s row: weekday average `w`, a weekend day's half that (Saturday 0.6 w, Sunday 0.4 w), a holiday's a
 *  fifth; 20 weekdays, 9 weekend days (4.5 weekdays' worth), a holiday. */
function allRow(ym: string, station: string, w: number): Record<string, unknown> {
    return {
        month: ym, station,
        'avg weekday': w, 'avg weekend': w / 2, 'avg sat': 0.6 * w, 'avg sun': 0.4 * w, 'avg holiday': w / 5,
        'total weekday': 20 * w, 'total weekend': 4.5 * w, 'total sat': 2.4 * w, 'total sun': 2 * w, 'total holiday': w / 5,
    }
}

/** Jan 2019 – Mar 2021: Grove Street grows 100/month (1000 → 3600 weekday riders), passing WTC (1450) in Jun 2019 and
 *  Newark (1850) in Oct 2019; Hoboken holds at 500. A day's average over weekdays and weekends is 1.5 w; a month's rides
 *  24.5 w. */
const YMS = Array.from({ length: 27 }, (_, i) => `${2019 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`)
const DATA = processRides(ridesRows(YMS.flatMap((ym, i) => [
    allRow(ym, 'Hoboken', 500), allRow(ym, 'Grove Street', 1000 + 100 * i), allRow(ym, 'WTC', 1450), allRow(ym, 'Newark', 1850),
])))

const GROVE = stationInfo('Grove Street') as StationInfo
const WTC = stationInfo('WTC') as StationInfo
const sp = (q: string) => new URLSearchParams(q)
const WSU = ['weekday', 'saturday', 'sunday']
const ALL_NOTES = ['s', 'e', 'u', 'p', 'w']

const home = (q: string) => ridesParams(sp(q))
const meta = (p: RidesParams) => ridesMeta(p, ridesCardModel(p, DATA))

describe('ridesParams', () => {
    it("decodes the home page's view as the page does", () => {
        expect(home('')).toEqual({
            station: undefined,
            metric: 'avg',
            groupBy: 'station',
            stations: [...STATIONS],
            dayTypes: WSU,
            timeRange: 'all',
            baselineYears: 3,
            excl: ALL_NOTES,
            mode: null,
            order: null,
            splitWeekend: false,
        })
        expect(home('m=t&g=d&t=p&s=go&d=wh&rm=l&b=1&x=w&rw')).toEqual({
            station: undefined,
            metric: 'total',
            groupBy: 'daytype',
            stations: ['Grove Street', 'Hoboken'],
            dayTypes: ['weekday', 'holiday'],
            timeRange: 'recent',
            baselineYears: 3,
            excl: ALL_NOTES,
            mode: 'lines',
            order: null,
            splitWeekend: false,
        })
    })

    it("recovery: always 2020 on (no `t`), with its baseline's years and exclusions; lines only", () => {
        expect(home('m=p&t=p&b=1&x=w&rm=s&g=d&rw')).toEqual({
            station: undefined,
            metric: 'pct2019',
            groupBy: 'daytype',
            stations: [...STATIONS],
            dayTypes: WSU,
            timeRange: 'all',
            baselineYears: 1,
            excl: ['w'],
            mode: null,
            order: null,
            splitWeekend: true,
        })
    })

    it("a station page's: by day type, avg or total, its station alone", () => {
        expect(ridesParams(sp('m=p&g=s&s=w&t=p&rm=s&b=1'), GROVE)).toEqual({
            station: GROVE,
            metric: 'avg',
            groupBy: 'daytype',
            stations: ['Grove Street'],
            dayTypes: WSU,
            timeRange: 'recent',
            baselineYears: 3,
            excl: ALL_NOTES,
            mode: null,
            order: null,
            splitWeekend: false,
        })
    })
})

describe('ridesMeta', () => {
    it('by station: the system total, its changes from a year before and from 2019, the busiest and quietest', () => {
        expect(meta(home(''))).toEqual({
            title: 'Avg PATH rides per day by station',
            subtitle: 'All PATH stations · Jan 2019 – Mar 2021 · Weekday, Weekend',
            ogTitle: 'Avg PATH rides per day by station · All PATH stations',
            description: 'Mar 2021: 11.1k avg daily rides (+19.4% vs Mar 2020; +48.0% vs Mar 2019). '
                + 'Busiest: Grove Street (5.4k); quietest: Hoboken (750). '
                + 'All PATH stations · Jan 2019 – Mar 2021 · Weekday, Weekend.',
        })
        expect(meta(home('m=t&s=go&d=w')).description).toBe(
            'Mar 2021: 82k rides (+41.4% vs Mar 2020; +141.2% vs Mar 2019). '
            + 'Busiest: Grove Street (72k); quietest: Hoboken (10k). '
            + 'Grove Street, Hoboken · Jan 2019 – Mar 2021 · Weekday.',
        )
    })

    it('by day type: each series, in the legend\'s order (a stack\'s top first), with its change from a year before', () => {
        expect(meta(home('g=d&m=t'))).toEqual({
            title: 'Monthly PATH ridership by day type',
            subtitle: 'All PATH stations · Jan 2019 – Mar 2021 · Weekday, Weekend',
            ogTitle: 'Monthly PATH ridership by day type · All PATH stations',
            description: 'Mar 2021 rides: Weekend 33.3k (+19.4% y/y), Weekday 148k (+19.4% y/y). '
                + 'All PATH stations · Jan 2019 – Mar 2021 · Weekday, Weekend.',
        })
    })

    it("recovery: each series' share of its baseline (by station, past 3: the highest and lowest)", () => {
        // `x=` excludes no notes' months, so 2019 is every station's baseline.
        expect(meta(home('m=p&x='))).toEqual({
            title: 'PATH ridership (% of 2017–19 avg) by station',
            subtitle: 'All PATH stations · Jan 2020 – Mar 2021 · Weekday, Weekend',
            ogTitle: 'PATH ridership (% of 2017–19 avg) by station · All PATH stations',
            description: 'Mar 2021, vs. 2017–19: highest Grove Street (300.0%), lowest WTC (100.0%). '
                + 'All PATH stations · Jan 2020 – Mar 2021 · Weekday, Weekend.',
        })
        expect(meta(home('m=p&x=&s=go')).description).toBe(
            'Mar 2021, vs. 2017–19: Grove Street 300.0%, Hoboken 100.0%. Grove Street, Hoboken · Jan 2020 – Mar 2021 · Weekday, Weekend.',
        )
        expect(meta(home('m=p&g=d&x=')).description).toBe(
            'Mar 2021, vs. 2017–19: Weekday 148.0%, Weekend 148.0%. All PATH stations · Jan 2020 – Mar 2021 · Weekday, Weekend.',
        )
        // By default WTC's 2019 weekends (`wtc-2019`) are left out of its baseline (the fixture's only year), as the page's.
        expect(meta(home('m=p&g=d')).description).toBe(
            'Mar 2021, vs. 2017–19: Weekend 208.5%, Weekday 148.0%. All PATH stations · Jan 2020 – Mar 2021 · Weekday, Weekend.',
        )
    })

    it("a station page's: the plot's own title and subtitle; the months in the description", () => {
        expect(meta(ridesParams(sp(''), GROVE))).toEqual({
            title: 'Avg rides per day',
            subtitle: 'Grove Street · By day type',
            ogTitle: 'Avg rides per day · Grove Street',
            description: 'Mar 2021 avg daily rides: Weekday 3.6k (+50.0% y/y), Weekend 1.8k (+50.0% y/y). '
                + 'Grove Street · By day type · Jan 2019 – Mar 2021.',
        })
        expect(meta(ridesParams(sp('m=t'), GROVE))).toEqual({
            title: 'Monthly rides',
            subtitle: 'Grove Street · By day type, with 12-month rolling average (Weekday + Weekend)',
            ogTitle: 'Monthly rides · Grove Street',
            description: 'Mar 2021 rides: Weekend 16.2k (+50.0% y/y), Weekday 72k (+50.0% y/y). '
                + 'Grove Street · By day type, with 12-month rolling average (Weekday + Weekend) · Jan 2019 – Mar 2021.',
        })
    })
})

describe('ridesXRange / ridesMonths', () => {
    const range = (q: string) => {
        const p = home(q)
        const m = ridesCardModel(p, DATA)
        return [ridesXRange(m, p), ridesMonths(m, p)]
    }
    const MAR_2021 = 2021 * 12 + 2
    it("the page's range, or (recovery; day types' lines over all time) the data's", () => {
        expect([range(''), range('t=p'), range('g=d'), range('g=d&t=p'), range('m=p')]).toEqual([
            [[dayIndex('2011-12-17'), dayIndex('2021-04-17')], [2019 * 12, MAR_2021]],
            [[dayIndex('2019-12-17'), dayIndex('2021-04-17')], [2020 * 12, MAR_2021]],
            [[2019 * 12, MAR_2021], [2019 * 12, MAR_2021]],
            [[dayIndex('2019-12-17'), dayIndex('2021-04-17')], [2020 * 12, MAR_2021]],
            [[2020 * 12, MAR_2021], [2020 * 12, MAR_2021]],
        ])
    })
})

describe('recovery card', () => {
    it("decodes `d` and `rw` (with both weekend days)", () => {
        expect([recoveryParams(sp('d=weh&rw&m=t'), GROVE), recoveryParams(sp('d=wh&rw'), GROVE)]).toEqual([
            { station: GROVE, dayTypes: ['weekday', 'saturday', 'sunday', 'holiday'], splitWeekend: true },
            { station: GROVE, dayTypes: ['weekday', 'holiday'], splitWeekend: false },
        ])
        expect(recoveryPageQuery(recoveryParams(sp('d=weh&rw'), GROVE))).toEqual([['d', 'weh'], ['rw', '']])
    })

    it("each day type's share of the station's 2017–19 average, less the notes' months", () => {
        const recovery = (p: ReturnType<typeof recoveryParams>) => recoveryMeta(p, recoveryModel(p, DATA))
        expect(recovery(recoveryParams(sp(''), GROVE))).toEqual({
            title: 'Ridership vs. 2017–19',
            subtitle: "Grove Street · Avg daily rides vs. the same calendar month's 2017–19 average, by day type",
            ogTitle: 'Ridership vs. 2017–19 · Grove Street',
            description: 'Mar 2021, vs. 2017–19: Weekday 300.0%, Weekend 300.0%. Grove Street · Jan 2020 – Mar 2021.',
        })
        // WTC's 2019 weekends (`wtc-2019`) leave its weekend without a baseline: no ratio.
        expect(recovery(recoveryParams(sp(''), WTC)).description).toBe(
            'Mar 2021, vs. 2017–19: Weekday 100.0%. World Trade Center · Jan 2020 – Mar 2021.',
        )
    })
})

describe('rank card', () => {
    it('decodes `d`', () => {
        expect(rankParams(sp('d=w&rw&m=t'), GROVE)).toEqual({ station: GROVE, dayTypes: ['weekday'] })
        expect([rankPageQuery(rankParams(sp('d=w'), GROVE)), rankPageQuery(rankParams(sp(''), GROVE))]).toEqual([[['d', 'w']], []])
    })

    it('the latest rank and rides, and the highest and lowest ranks with the latest month each was held', () => {
        const rank = (q: string, s: StationInfo) => {
            const p = rankParams(sp(q), s)
            return rankMeta(p, stationRanks(DATA, s.station, p.dayTypes))
        }
        expect(rank('', GROVE)).toEqual({
            title: 'Rank among 13 stations',
            subtitle: 'Grove Street · By monthly rides (Weekday + Weekend); #1 = busiest',
            ogTitle: 'Rank among 13 stations · Grove Street',
            description: 'Mar 2021: #1 of 13 (88.2k rides). Highest: #1 (now); lowest: #3 (last May 2019). '
                + 'Grove Street · By monthly rides (Weekday + Weekend); #1 = busiest.',
        })
        expect(rank('d=w', stationInfo('Hoboken') as StationInfo).description).toBe(
            'Mar 2021: #4 of 13 (10k rides). Hoboken · By monthly rides (Weekday); #1 = busiest.',
        )
    })
})
