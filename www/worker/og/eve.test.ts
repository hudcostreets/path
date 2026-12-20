import { describe, expect, it } from 'vitest'
import { type EvePayload, eveAgg, evePayload } from '../../src/eve-view'
import { eveCard, eveChart, eveMeta, eveParams, eveRange, eveSummary } from './eve'

/** Weekday averages `e` entries and `x` exits; Saturday half those, Sunday a quarter, holidays a tenth; 20 weekdays,
 *  4 Saturdays, 5 Sundays and a holiday a month. */
function raw(ym: string, station: string, e: number, x: number): Record<string, unknown> {
    return {
        ym, station,
        weekday_days: 20, saturday_days: 4, sunday_days: 5, holiday_days: 1,
        weekday_entries: e, saturday_entries: e / 2, sunday_entries: e / 4, holiday_entries: e / 10,
        weekday_exits: x, saturday_exits: x / 2, sunday_exits: x / 4, holiday_exits: x / 10,
    }
}

const month = (ym: string, k = 1) => [
    raw(ym, 'Grove Street', 1000 * k, 1200 * k),
    raw(ym, 'Christopher St.', 100 * k, 50 * k),
    raw(ym, 'WTC', 3000 * k, 4000 * k),
]
// The data's months run Jun 2021 – Nov 2026, so the page's default range (its last five years) starts in Dec 2021,
// leaving out Jun 2021's outliers.
const DATA: EvePayload = evePayload([...month('2021-06', 1000), ...month('2021-12'), ...month('2026-11')])

const params = (q: string) => eveParams(new URLSearchParams(q))

function meta(q: string) {
    const p = params(q)
    const range = eveRange(p, DATA)
    return eveMeta(p, eveAgg(DATA, { stations: p.stations, dayTypes: p.dayTypes, ...range }), range)
}

describe('eveParams / eveRange', () => {
    it('decodes the page params; the range defaults to the data\'s last five years', () => {
        expect(params('s=gc&d=wh&ym=25-01,25-12&hx=w')).toEqual({
            stations: ['Grove Street', 'Christopher Street'],
            dayTypes: ['weekday', 'holiday'],
            ym: { from: '2025-01', to: '2025-12' },
        })
        expect([eveRange(params(''), DATA), eveRange(params('ym=21-06,21-06'), DATA)]).toEqual([
            { from: '2021-12', to: '2026-11' },
            { from: '2021-06', to: '2021-06' },
        ])
    })
})

describe('eveMeta', () => {
    it('the default view: system totals and gap, the stations\' range of gaps; the scope, months and days', () => {
        expect(meta('')).toEqual({
            title: 'Entry vs. Exit disparity, by station',
            subtitle: 'All PATH stations · Dec 2021 – Nov 2026 · 58 days (40 wkdy + 8 Sat + 10 Sun)',
            ogTitle: 'Entry vs. Exit disparity, by station · All PATH stations',
            description: '191k entries, 244k exits (gap -28.0%). Station gaps: WTC -33% to Christopher St. +50%. All PATH stations · Dec 2021 – Nov 2026 · 58 days (40 wkdy + 8 Sat + 10 Sun).',
        })
    })

    it('a station filter, day types and an explicit range: the months the data has in it', () => {
        expect(meta('s=go&d=wh&ym=21-01,21-12')).toEqual({
            title: 'Entry vs. Exit disparity, by station',
            subtitle: 'Grove Street, Hoboken · Jun 2021 – Dec 2021 · 42 days (40 wkdy + 2 hol)',
            ogTitle: 'Entry vs. Exit disparity, by station · Grove Street, Hoboken',
            // One station in the data: its totals are the system's.
            description: '20.1M entries, 24.1M exits (gap -20.0%). Grove Street, Hoboken · Jun 2021 – Dec 2021 · 42 days (40 wkdy + 2 hol).',
        })
    })

    it('a range without data: the range asked for, no numbers', () => {
        expect(meta('ym=19-01,19-12')).toEqual({
            title: 'Entry vs. Exit disparity, by station',
            subtitle: 'All PATH stations · Jan 2019 – Dec 2019',
            ogTitle: 'Entry vs. Exit disparity, by station · All PATH stations',
            description: 'All PATH stations · Jan 2019 – Dec 2019.',
        })
    })
})

describe('eveSummary', () => {
    it('names the stations at either end of the gaps', () => {
        const agg = eveAgg(DATA, { stations: [], dayTypes: ['weekday'], from: '2026-11', to: '2026-11' })
        expect(eveSummary(agg)).toBe('82k entries, 105k exits (gap -28.0%). Station gaps: WTC -33% to Christopher St. +50%.')
    })
})

describe('eveChart', () => {
    const svg = eveChart(eveAgg(DATA, { stations: [], dayTypes: ['weekday', 'saturday', 'sunday'], from: '2021-12', to: '2026-11' }))
    const texts = [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map(m => m[1])

    it('an entries bar and an exits bar per station, busiest first', () => {
        const bars = [...svg.matchAll(/<rect [^>]*fill="(#2e7d32|#ef6c00)"\/>/g)].map(m => m[1])
        // Then the legend's two bar swatches.
        expect(bars).toEqual([...Array(3).fill(['#2e7d32', '#ef6c00']).flat(), '#2e7d32', '#ef6c00'])
    })

    it('labels: value ticks, ratio ticks, each station\'s gap, slanted names, legend, the system\'s totals', () => {
        expect(texts).toEqual([
            '200k', '150k', '100k', '50k', '0', '50k', '100k', '150k', '200k',
            '-60%', '-40%', '-20%', '+0%', '+20%', '+40%', '+60%',
            '-33%', '-20%', '+50%',
            'WTC', 'Grove Street', 'Christopher St.',
            'Entries', 'Exits', '1 − exits/entries',
            'System', '191k entries', '244k exits', 'gap -28.0%',
        ])
        expect([...svg.matchAll(/transform="rotate\((-?\d+) /g)].map(m => m[1])).toEqual(['-30', '-30', '-30'])
    })
})

describe('eveCard', () => {
    it('frames the chart: header, footer naming the data\'s last month', () => {
        const { svg } = eveCard(params(''), DATA)
        const texts = [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map(m => m[1])
        expect(texts.slice(0, 3)).toEqual([
            'PATH Ridership',
            'Entry vs. Exit disparity, by station',
            'All PATH stations · Dec 2021 – Nov 2026 · 58 days (40 wkdy + 8 Sat + 10 Sun)',
        ])
        expect(texts.slice(-2)).toEqual(['pa.hccs.dev', 'PANYNJ data through Nov 2026'])
    })
})
