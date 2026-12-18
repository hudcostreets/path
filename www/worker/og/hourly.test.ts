import { describe, expect, it } from 'vitest'
import { type HourlyRow, hourlySeries } from '../../src/hourly-view'
import { resolveSlug } from '../../src/stations'
import { rangeInData } from '../../src/hourly-view'
import { type HourlyData, hourlyCard, hourlyChart, hourlyMeta, hourlyParams, hourlySummary, hourlyView, hourName } from './hourly'

/** Weekday entries `v`, Saturday `v/2`, Sunday `v/4`; exits double those. */
function row(year: number, month: number, station: string, hour: number, v: number): HourlyRow {
    return {
        year, month, station, hour,
        avg_weekday_entry: v, avg_saturday_entry: v / 2, avg_sunday_entry: v / 4,
        avg_weekday_exit: 2 * v, avg_saturday_exit: v, avg_sunday_exit: v / 2,
        avg_holiday_entries: v / 10, avg_holiday_exits: v / 5,
    }
}

/** Grove Street and Hoboken, at 3am and 8am, in a month. */
const month = (year: number, m: number, k = 1) => [
    row(year, m, 'Grove Street', 3, 40 * k), row(year, m, 'Grove Street', 8, 4000 * k),
    row(year, m, 'Hoboken', 3, 20 * k), row(year, m, 'Hoboken', 8, 2000 * k),
]
// May 2026 is the hourly data's last month; Jan 2022 repeats it (so averages over both are May's); Nov 2021 falls
// outside the home page's default range (its outliers would show if it didn't).
const ROWS: HourlyRow[] = [...month(2021, 11, 100), ...month(2022, 1), ...month(2026, 5)]
// The monthly data runs six months past the hourly: the home page's default range is Dec 2021 – Nov 2026.
const DATA: HourlyData = { rows: ROWS, homeMonths: { from: '2017-01', to: '2026-11' } }
const GROVE = resolveSlug('grove-street').info

const params = (q: string, station = undefined as typeof GROVE) => hourlyParams(new URLSearchParams(q), station)

function meta(q: string, station?: typeof GROVE) {
    const p = params(q, station)
    const v = hourlyView(p, DATA)
    return hourlyMeta(p, v, hourlySeries(ROWS, v), v.dateRange && rangeInData(ROWS, v.dateRange))
}

describe('hourlyMeta', () => {
    it('week axis, by day type: the stacked total peaks and bottoms out; the home default range, cut to the data', () => {
        // Hours with no rows are 0 (`hourlyMeans`), so the quietest hour is Sunday's first.
        expect(meta('hg=d&hx=w&s=go')).toEqual({
            title: 'Avg hourly entries over the week',
            subtitle: 'Grove Street, Hoboken · Jan 2022 – May 2026 · Weekdays + Weekends',
            ogTitle: 'Avg hourly entries over the week · Grove Street, Hoboken',
            description: 'Busiest hour: Mon–Fri 8am (6k entries); quietest: Sun 12am (0). Grove Street, Hoboken · Jan 2022 – May 2026 · Weekdays + Weekends.',
        })
        // An explicit range: the outlier month counts.
        expect(meta('hg=d&hx=w&s=go&ym=21-11,21-11').description).toBe(
            'Busiest hour: Mon–Fri 8am (600k entries); quietest: Sun 12am (0). Grove Street, Hoboken · Nov 2021 · Weekdays + Weekends.',
        )
    })

    it('a station page, by direction: each series peaks', () => {
        // The station page's default range: the hourly data's last 12 months, of which the fixture has one.
        expect(meta('hg=r&d=w', GROVE)).toEqual({
            title: 'Avg hourly entries vs. exits',
            subtitle: 'Grove Street · May 2026 · Weekdays',
            ogTitle: 'Avg hourly entries vs. exits · Grove Street',
            description: 'Peaks: Entries 8am (4k), Exits 8am (8k). Grove Street · May 2026 · Weekdays.',
        })
    })

    it('home default: by station, the last five years, all stations', () => {
        expect(meta('').subtitle).toBe('All PATH stations · Jan 2022 – May 2026 · Weekdays + Weekends')
        expect(meta('s=gojw').ogTitle).toBe('Avg hourly entries by station · 4 stations')
        // Holidays have no day of the week.
        expect(meta('hx=w&d=wh').subtitle).toBe('All PATH stations · Jan 2022 – May 2026 · Weekdays')
    })
})

describe('hourlySummary', () => {
    it('24h by day type: grouped, so each series peaks', () => {
        const v = hourlyView(params('hg=d&s=go'), DATA)
        expect(hourlySummary(v, hourlySeries(ROWS, v))).toBe('Peaks: Weekday 8am (6k), Weekend 8am (2.25k).')
        const split = hourlyView(params('hg=d&hw&s=go'), DATA)
        expect(hourlySummary(split, hourlySeries(ROWS, split))).toBe('Peaks: Weekday 8am (6k), Saturday 8am (3k), Sunday 8am (1.5k).')
    })
})

describe('hourName', () => {
    it('names day-axis and week-axis hours', () => {
        expect([0, 8, 12, 17].map(h => hourName(h, false))).toEqual(['12am', '8am', '12pm', '5pm'])
        expect([3, 32, 71].map(h => hourName(h, true))).toEqual(['Sun 3am', 'Mon–Fri 8am', 'Sat 11pm'])
    })
})

/** The chart's bars: `rect`s by fill, past the background, gridlines and legend swatches. */
function barFills(svg: string, skip: number): Record<string, number> {
    const fills = [...svg.matchAll(/<rect [^>]*fill="([^"]+)"\/>/g)].map(m => m[1]).slice(skip)
    const counts: Record<string, number> = {}
    for (const f of fills) counts[f] = (counts[f] ?? 0) + 1
    return counts
}

describe('hourlyChart', () => {
    it('draws a bar per nonzero (series, hour), then a swatch per series', () => {
        const v = hourlyView(params('hg=d&hx=w&s=go'), DATA)
        const svg = hourlyChart(v, hourlySeries(ROWS, v))
        const grid = [...svg.matchAll(/fill="#262c36"/g)].length
        // Sun, Mon–Fri and Sat each have 3am and 8am bars; then three swatches.
        expect(barFills(svg, grid)).toEqual({ '#ff3fc6': 3, '#ff633b': 3, '#5f9bff': 3 })
    })

    it('in lines mode (`hm=l`): a line per series and run of values, in trace order; no bars', () => {
        const v = hourlyView(params('hg=d&hx=w&s=go&hm=l'), DATA)
        const svg = hourlyChart(v, hourlySeries(ROWS, v))
        const lines = [...svg.matchAll(/<polyline points="([^"]+)" fill="none" stroke="([^"]+)"/g)]
            .map(([, pts, stroke]) => [stroke, pts.split(' ').length])
        // Each day type fills its own 24 hours (Sat, Mon–Fri, Sun: the legend's Sun, Mon–Fri, Sat, reversed).
        expect(lines).toEqual([['#5f9bff', 24], ['#ff633b', 24], ['#ff3fc6', 24]])
        const grid = [...svg.matchAll(/fill="#262c36"/g)].length
        expect(barFills(svg, grid)).toEqual({ '#ff3fc6': 1, '#ff633b': 1, '#5f9bff': 1 })
    })

    it('frames the chart: header, footer naming the data\'s last month', () => {
        const { svg } = hourlyCard(params('hg=r', GROVE), DATA)
        const texts = [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map(m => m[1])
        expect(texts.slice(0, 3)).toEqual(['PATH Ridership', 'Avg hourly entries vs. exits', 'Grove Street · May 2026 · Weekdays + Weekends'])
        expect(texts.slice(-2)).toEqual(['pa.hccs.dev', 'PANYNJ data through May 2026'])
    })
})
