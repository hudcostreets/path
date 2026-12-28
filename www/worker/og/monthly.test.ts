import { describe, expect, it } from 'vitest'
import { type MonthlyRow, monthlyRows, monthlySeries } from '../../src/monthly-view'
import { resolveSlug } from '../../src/stations'
import { monthlyCard, monthlyChart, monthlyMeta, monthlyParams, monthlySummary } from './monthly'

/** Weekday average `w`, a weekend day's half that (Saturday 0.6 w, Sunday 0.4 w), a holiday's a fifth; totals over 20
 *  weekdays, 9 weekend days (4 Saturdays, 5 Sundays) and a holiday. */
function allRow(ym: string, station: string, w: number): Record<string, unknown> {
    return {
        month: ym, station,
        'avg weekday': w, 'avg weekend': w / 2, 'avg sat': 0.6 * w, 'avg sun': 0.4 * w, 'avg holiday': w / 5,
        'total weekday': 20 * w, 'total weekend': 4.5 * w, 'total sat': 2.4 * w, 'total sun': 2 * w, 'total holiday': w / 5,
    }
}

const both = (ym: string, grove: number, hoboken: number) => [allRow(ym, 'Grove Street', grove), allRow(ym, 'Hoboken', hoboken)]
/** Sep 2019 peaks; Nov 2026 is the last month. */
const ROWS: MonthlyRow[] = monthlyRows([
    ...both('2019-09', 40000, 20000), ...both('2019-11', 20000, 10000),
    ...both('2024-11', 10000, 10000),
    ...both('2025-11', 16000, 8000), ...both('2025-12', 10000, 10000),
    ...both('2026-11', 20000, 10000),
])
const GROVE = resolveSlug('grove-street').info

const params = (q: string, station?: typeof GROVE) => monthlyParams(new URLSearchParams(q), station)

function meta(q: string, station?: typeof GROVE) {
    const p = params(q, station)
    return monthlyMeta(p, monthlySeries(ROWS, p))
}

const MEAN = '#e6edf3'
const UNDER = 'rgba(13,17,23,0.8)'

/** The SVG's polylines: stroke, width, dash, point count, and whether flat (every point's y the same). */
function polylines(svg: string) {
    return [...svg.matchAll(/<polyline points="([^"]+)" [^>]*stroke="([^"]+)" stroke-width="([^"]+)"[^>]*?(?: stroke-dasharray="([^"]+)")?\/>/g)].map(m => {
        const ys = m[1].split(' ').map(p => p.split(',')[1])
        return { stroke: m[2], width: m[3], dash: m[4] ?? null, points: ys.length, flat: ys.every(y => y === ys[0]) }
    })
}

describe('monthlyParams', () => {
    it('decodes the page params as the page does; a station page plots its station', () => {
        expect(params('s=go&d=wh&m=t&hx=w')).toEqual({
            station: undefined,
            stations: ['Grove Street', 'Hoboken'],
            dayTypes: ['weekday', 'holiday'],
            metric: 'total',
            mode: null,
            means: null,
            hues: false,
        })
        expect(params('s=go&m=p', GROVE)).toEqual({
            station: GROVE,
            stations: ['Grove Street'],
            dayTypes: ['weekday', 'saturday', 'sunday'],
            metric: 'avg',
            mode: null,
            means: null,
            hues: false,
        })
    })

    it('`?mm`: lines, else the default (grouped bars) as `null`, as the page resolves it', () => {
        expect(['mm=l', 'mm=g', 'mm=s', 'mm=x', ''].map(q => params(q).mode)).toEqual(['lines', null, null, null, null])
    })

    it("`?ma`: a window the picker offers (10, 5, 3 years) or off, else the default (every year) as `null`", () => {
        expect(['ma=10', 'ma=5', 'ma=3', 'ma=0', 'ma=a', 'ma=7', 'ma=1', 'ma=x', ''].map(q => params(q).means))
            .toEqual(['10', '5', '3', 'off', null, null, null, null, null])
    })

    it('`?mv`: a hue per year (present), else shades of one', () => {
        expect(['mv', 'mv=1', ''].map(q => params(q).hues)).toEqual([true, true, false])
    })
})

describe('monthlyMeta', () => {
    it('the default view: the last month, vs a year before and 2019, and the highest month', () => {
        // Weekday + weekend averages: 1.5 w per station.
        expect(meta('')).toEqual({
            title: 'Avg daily rides by month',
            subtitle: 'All PATH stations · Weekday + Weekend (excl. holiday)',
            ogTitle: 'Avg daily rides by month · All PATH stations',
            description: 'Nov 2026: 45k avg daily rides (+25.0% vs Nov 2025; +0.0% vs Nov 2019). Highest: Sep 2019 (90k). All PATH stations · Weekday + Weekend (excl. holiday).',
        })
    })

    it('a station page, totals, weekdays', () => {
        expect(meta('m=t&d=w', GROVE)).toEqual({
            title: 'Rides by month',
            subtitle: 'Grove Street · Weekday',
            ogTitle: 'Rides by month · Grove Street',
            description: 'Nov 2026: 400k rides (+25.0% vs Nov 2025; +0.0% vs Nov 2019). Highest: Sep 2019 (800k). Grove Street · Weekday.',
        })
    })
})

describe('monthlySummary', () => {
    it('leaves out a comparison without a value', () => {
        const series = monthlySeries(ROWS.filter(r => r.year === 2019 || (r.year === 2025 && r.cal_month === 12)), { stations: [], dayTypes: ['weekday'], metric: 'avg' })
        expect(monthlySummary(series, 'avg daily rides')).toBe('Dec 2025: 20k avg daily rides. Highest: Sep 2019 (60k).')
        expect(monthlySummary([], 'rides')).toBe('')
    })
})

describe('monthlyChart', () => {
    it('a bar per nonzero (month, year), years in order within each month; Jan–Dec labels; the years\' legend', () => {
        const series = monthlySeries(ROWS, { stations: [], dayTypes: ['weekday', 'saturday', 'sunday'], metric: 'avg' })
        const svg = monthlyChart(series)
        const colors = Object.fromEntries(series.map(s => [s.color, s.name]))
        const bars = [...svg.matchAll(/<rect [^>]*fill="([^"]+)"\/>/g)].map(m => colors[m[1]]).filter(Boolean)
        // Sep: 2019; Nov: 2019, 2024, 2025, 2026; Dec: 2025; then the legend's swatches.
        expect(bars).toEqual(['2019', '2019', '2024', '2025', '2026', '2025', '2019', '2024', '2025', '2026'])
        const texts = [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map(m => m[1])
        expect(texts.slice(-17)).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', '2019', '2024', '2025', '2026', 'avg'])
    })

    it("grouped: each month's mean as a flat line across its bars (underlays first, as pltly's); the legend's mean is a line", () => {
        const series = monthlySeries(ROWS, { stations: [], dayTypes: ['weekday', 'saturday', 'sunday'], metric: 'avg' })
        expect(polylines(monthlyChart(series))).toEqual([
            // Sep, Nov, Dec: underlays, then lines
            ...Array(3).fill({ stroke: UNDER, width: '6', dash: null, points: 2, flat: true }),
            ...Array(3).fill({ stroke: MEAN, width: '3', dash: null, points: 2, flat: true }),
            { stroke: MEAN, width: '3', dash: null, points: 2, flat: true },
        ])
    })

    it('lines (`?mm=l`): a line per year through its consecutive months (a lone month only its marker), then a dotted line through the means', () => {
        const series = monthlySeries(ROWS, { stations: [], dayTypes: ['weekday', 'saturday', 'sunday'], metric: 'avg' })
        const color = (year: string) => series.find(s => s.name === year)!.color
        const svg = monthlyChart(series, 'lines')
        expect(polylines(svg)).toEqual([
            // 2025: Nov–Dec; the means: Nov–Dec (Sep's is alone)
            { stroke: color('2025'), width: '3', dash: null, points: 2, flat: false },
            { stroke: MEAN, width: '3', dash: '1 6', points: 2, flat: false },
            // The legend: a dot on a line per year, then the mean's dotted line
            ...['2019', '2024', '2025', '2026'].map(y => ({ stroke: color(y), width: '2', dash: null, points: 2, flat: true })),
            { stroke: MEAN, width: '3', dash: '1 6', points: 2, flat: true },
        ])
        // A marker per (year, month) with a value: 2019's Sep and Nov, 2024's Nov, 2025's Nov and Dec, 2026's Nov; then
        // the legend's dots. No bars.
        const dots = [...svg.matchAll(/<circle [^>]*fill="([^"]+)"/g)].map(m => series.find(s => s.color === m[1])?.name)
        expect(dots).toEqual(['2019', '2019', '2024', '2025', '2025', '2026', '2019', '2024', '2025', '2026'])
        expect([...svg.matchAll(/<rect [^>]*fill="([^"]+)"/g)].filter(m => series.some(s => s.color === m[1]))).toEqual([])
    })

    it("grouped, a window (`?ma=3`): each year's trailing mean over its bar, joined to the next year's; none where a year in the window has no value", () => {
        const series = monthlySeries(ROWS, { stations: [], dayTypes: ['weekday', 'saturday', 'sunday'], metric: 'avg' })
        const svg = monthlyChart(series, null, '3')
        // Only November has 3 years of values before 2025 and 2026: 45k, 30k, 36k, 45k, so 37k and 37k.
        expect(polylines(svg)).toEqual([
            { stroke: UNDER, width: '6', dash: null, points: 2, flat: true },
            { stroke: MEAN, width: '3', dash: null, points: 2, flat: true },
            { stroke: MEAN, width: '3', dash: null, points: 2, flat: true },
        ])
        // From 2025's November bar's center to 2026's, at 37k (the bars' scale: 2019's 45k)
        const bars = [...svg.matchAll(/<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" fill="([^"]+)"\/>/g)]
            .map(m => ({ x: +m[1], y: +m[2], w: +m[3], h: +m[4], year: series.find(s => s.color === m[5])?.name }))
            .filter(b => b.year)
        // Sep: 2019; Nov: 2019, 2024, 2025, 2026; Dec: 2025
        const nov = (year: string) => bars.slice(1, 5).find(b => b.year === year)!
        const baseY = nov('2019').y + nov('2019').h
        const y37k = baseY - nov('2019').h * 37 / 45
        const [line] = [...svg.matchAll(/<polyline points="([^"]+)" [^>]*stroke="#e6edf3"/g)].map(m => m[1].split(' ').map(pt => pt.split(',').map(Number)))
        const expected = [[nov('2025').x + nov('2025').w / 2, y37k], [nov('2026').x + nov('2026').w / 2, y37k]]
        line.forEach((pt, i) => pt.forEach((v, j) => expect(v).toBeCloseTo(expected[i][j], 0)))
        const texts = [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map(m => m[1])
        expect(texts.slice(-5)).toEqual(['2019', '2024', '2025', '2026', '3-yr avg'])
    })

    it('no means: off (`?ma=0`), or a window longer than the years (`?ma=10`); neither in the legend', () => {
        const series = monthlySeries(ROWS, { stations: [], dayTypes: ['weekday', 'saturday', 'sunday'], metric: 'avg' })
        for (const mode of [null, 'lines'] as const) {
            for (const means of ['off', '10'] as const) {
                const svg = monthlyChart(series, mode, means)
                expect(polylines(svg).filter(l => l.stroke === MEAN || l.stroke === UNDER)).toEqual([])
                const texts = [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map(m => m[1])
                expect(texts.slice(-5)).toEqual(['Dec', '2019', '2024', '2025', '2026'])
            }
        }
    })

    it("lines, a window (`?ma=3`): the latest 3 years' mean at each month; only November has 3 (a lone point, so no line), and the legend names it", () => {
        const series = monthlySeries(ROWS, { stations: [], dayTypes: ['weekday', 'saturday', 'sunday'], metric: 'avg' })
        const svg = monthlyChart(series, 'lines', '3')
        expect(polylines(svg).filter(l => l.stroke === MEAN)).toEqual([{ stroke: MEAN, width: '3', dash: '1 6', points: 2, flat: true }])
        const texts = [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map(m => m[1])
        expect(texts.slice(-1)).toEqual(['3-yr avg'])
    })

    it('frames the chart: header, footer naming the data\'s last month', () => {
        const { svg } = monthlyCard(params('s=g'), ROWS)
        const texts = [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map(m => m[1])
        expect(texts.slice(0, 3)).toEqual(['PATH Ridership', 'Avg daily rides by month', 'Grove Street · Weekday + Weekend (excl. holiday)'])
        expect(texts.slice(-2)).toEqual(['pa.hccs.dev', 'PANYNJ data through Nov 2026'])
    })
})
