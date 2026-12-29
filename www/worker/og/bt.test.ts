import { describe, expect, it } from 'vitest'
import { CROSSINGS, MONTHS, VEHICLE_TYPES, ezpassRows, trafficRows } from '../../src/bt-view'
import {
    btMonthlyMeta, btMonthlyPageQuery, btMonthlyParams, btMonthlySeries, btTrafficChart, btTrafficMeta, btTrafficModel,
    btTrafficPageQuery, btTrafficParams, shareTicks,
} from './bt'

const row = (crossing: string, type: string, year: number, month: string, count: number) =>
    ({ Crossing: crossing, Type: type, Year: year, Month: month, Count: count })

/** Jan 2019 – Feb 2021 (then zeros through Dec): Lincoln's autos grow 10/month (1000 → 1250), its trucks hold at 100,
 *  Holland's autos and trucks at 500 and 50. All crossings: 1650 + 10/month. */
const YMS = Array.from({ length: 26 }, (_, i) => ({ year: 2019 + Math.floor(i / 12), month: MONTHS[i % 12] }))
const ROWS = trafficRows([
    ...YMS.flatMap(({ year, month }, i) => [
        row('Lincoln Tunnel', 'Automobiles', year, month, 1000 + 10 * i),
        row('Lincoln Tunnel', 'Trucks', year, month, 100),
        row('Holland Tunnel', 'Automobiles', year, month, 500),
        row('Holland Tunnel', 'Trucks', year, month, 50),
    ]),
    ...MONTHS.slice(2).map(month => row('Lincoln Tunnel', 'Automobiles', 2021, month, 0)),
])
const EZPASS = ezpassRows([
    { Crossing: 'Lincoln Tunnel', Year: 2019, Month: 'Annual', 'E-Z Pass Percent': 80 },
    { Crossing: 'Lincoln Tunnel', Year: 2020, Month: 'Annual', 'E-Z Pass Percent': 85 },
    { Crossing: 'Holland Tunnel', Year: 2019, Month: 'Annual', 'E-Z Pass Percent': 70 },
    { Crossing: 'Holland Tunnel', Year: 2020, Month: 'Annual', 'E-Z Pass Percent': 72 },
])

const sp = (q: string) => new URLSearchParams(q)
const traffic = (q: string) => {
    const p = btTrafficParams(sp(q))
    return btTrafficMeta(p, btTrafficModel(p, ROWS, EZPASS))
}

describe('btTrafficParams', () => {
    it("decodes the page's view; E-ZPass is by crossing over every vehicle, and only traffic takes `t`", () => {
        expect([btTrafficParams(sp('')), btTrafficParams(sp('c=&v='))]).toEqual([
            { mode: 'traffic', stackBy: 'crossing', timeRange: 'all', crossings: [...CROSSINGS], types: [...VEHICLE_TYPES], plotMode: null },
            { mode: 'traffic', stackBy: 'crossing', timeRange: 'all', crossings: [...CROSSINGS], types: [...VEHICLE_TYPES], plotMode: null },
        ])
        expect(btTrafficParams(sp('m=e&g=v&t=r&v=t&c=lh&bm=l'))).toEqual({
            mode: 'ezpass', stackBy: 'crossing', timeRange: 'all', crossings: ['Holland Tunnel', 'Lincoln Tunnel'], types: [...VEHICLE_TYPES], plotMode: null,
        })
        expect(btTrafficPageQuery(btTrafficParams(sp('m=v&g=v&t=r&v=at&c=g')))).toEqual([
            ['c', 'g'], ['g', 'v'], ['m', 'v'], ['v', 'ta'],
        ])
    })

    it('`?bm`: traffic as lines, else its default stack (`null`); the shares are always lines', () => {
        expect(['bm=l', 'bm=s', 'bm=g', '', 'm=v&bm=l', 'm=e&bm=l'].map(q => btTrafficParams(sp(q)).plotMode))
            .toEqual(['lines', null, null, null, null, null])
        expect(btTrafficPageQuery(btTrafficParams(sp('bm=l&t=r')))).toEqual([['bm', 'l'], ['t', 'r']])
    })
})

describe('btTrafficMeta', () => {
    it("traffic: the latest month's total, its changes from a year before and from 2019, the busiest and quietest", () => {
        expect(traffic('')).toEqual({
            title: 'Monthly traffic by crossing',
            subtitle: 'All crossings · Jan 2019 – Feb 2021',
            ogTitle: 'Monthly traffic by crossing · PANYNJ bridges & tunnels',
            description: 'Feb 2021: 1.9k vehicles (+6.7% vs Feb 2020; +14.5% vs Feb 2019). '
                + 'Busiest: Lincoln (1.35k); quietest: Holland (550). All crossings · Jan 2019 – Feb 2021.',
        })
        expect(traffic('c=l&v=t')).toEqual({
            title: 'Monthly traffic by crossing',
            subtitle: 'Lincoln · Trucks · Jan 2019 – Feb 2021',
            ogTitle: 'Monthly traffic by crossing · Lincoln',
            description: 'Feb 2021: 100 vehicles (+0.0% vs Feb 2020; +0.0% vs Feb 2019). Lincoln · Trucks · Jan 2019 – Feb 2021.',
        })
    })

    it('by vehicle type: each, the top of the stack first; 2020 on, from the range\'s Dec 2019', () => {
        expect(traffic('g=v&t=r').description).toBe(
            'Feb 2021: 1.9k vehicles (+6.7% vs Feb 2020; +14.5% vs Feb 2019). Autos 1.75k, Trucks 150. '
            + 'All crossings · Dec 2019 – Feb 2021.',
        )
    })

    it("shares: of the same month of 2019, or of E-ZPass, each crossing's", () => {
        expect(traffic('m=v')).toEqual({
            title: '% of 2019, by crossing',
            subtitle: 'All crossings · Jan 2020 – Feb 2021',
            ogTitle: '% of 2019, by crossing · PANYNJ bridges & tunnels',
            description: 'Feb 2021, vs. Feb 2019: Holland 100.0%, Lincoln 121.6%. All crossings · Jan 2020 – Feb 2021.',
        })
        expect(traffic('m=e&v=t')).toEqual({
            title: 'E-ZPass adoption by crossing',
            subtitle: 'All crossings · 2019–2020',
            ogTitle: 'E-ZPass adoption by crossing · PANYNJ bridges & tunnels',
            description: '2020 E-ZPass share: Holland 72.0%, Lincoln 85.0%. All crossings · 2019–2020.',
        })
    })
})

describe('btMonthlyMeta', () => {
    it("the latest month, its changes, and the highest month, for the selected crossings and types", () => {
        const monthly = (q: string) => {
            const p = btMonthlyParams(sp(q))
            return btMonthlyMeta(p, btMonthlySeries(p, ROWS))
        }
        expect(monthly('')).toEqual({
            title: 'Monthly traffic, by month',
            subtitle: 'All crossings · 2019–2021',
            ogTitle: 'Monthly traffic, by month · PANYNJ bridges & tunnels',
            description: 'Feb 2021: 1.9k vehicles (+6.7% vs Feb 2020; +14.5% vs Feb 2019). Highest: Feb 2021 (1.9k). '
                + 'All crossings · 2019–2021.',
        })
        expect(monthly('c=h&v=a').subtitle).toBe('Holland · Autos · 2019–2021')
    })
})

describe('shareTicks', () => {
    it('round steps around the shares, at most 7', () => {
        expect(shareTicks(0.741, 0.936).map(t => t.label)).toEqual(['70%', '75%', '80%', '85%', '90%', '95%'])
        expect(shareTicks(0.304, 1.545).map(t => t.label)).toEqual(['20%', '40%', '60%', '80%', '100%', '120%', '140%', '160%'])
    })
})

describe('btMonthlyParams', () => {
    it('`?c`, `?v`, `?ma` (a window or off, else every year as `null`) and `?mv` (the years\' colors); an old `?mm` (lines, gone) dropped', () => {
        expect(btMonthlyParams(sp('c=g&v=t&mm=l&ma=5&mv=hues'))).toEqual({ crossings: ['George Washington Bridge'], types: ['Trucks'], means: '5', ramp: 'hues' })
        expect(['ma=a', 'ma=0', 'ma=4', ''].map(q => btMonthlyParams(sp(q)).means)).toEqual([null, 'off', null, null])
        expect(btMonthlyPageQuery(btMonthlyParams(sp('mm=l&c=g&ma=0')))).toEqual([['c', 'g'], ['ma', '0']])
        expect(btMonthlyPageQuery(btMonthlyParams(sp('mv&c=g')))).toEqual([['c', 'g'], ['mv', 'hues']])
        expect(btMonthlyPageQuery(btMonthlyParams(sp('mv=2011+000000+2026+ffffff')))).toEqual([['mv', '2011 000000 2026 ffffff']])
    })
})

describe('btTrafficChart', () => {
    /** The chart's marks in a series' color, or the 12-month average's: bars or lines (legend swatches left out). */
    function marks(q: string) {
        const p = btTrafficParams(sp(q))
        const m = btTrafficModel(p, ROWS, EZPASS)
        const names = Object.fromEntries(m.series.map(s => [s.color, s.name]))
        const svg = btTrafficChart(p, m)
        const bars = new Set([...svg.matchAll(/<rect [^>]*height="([^"]+)" fill="([^"]+)"/g)].filter(r => names[r[2]] && Number(r[1]) > 14.5).map(r => names[r[2]]))
        const lines = [...svg.matchAll(/<polyline points="([^"]+)" [^>]*stroke="([^"]+)"/g)]
            .filter(l => l[1].split(' ').length > 2)
            .map(l => names[l[2]] ?? (l[2] === 'rgba(255,255,255,0.7)' ? '12mo avg' : l[2]))
        return { bars: [...bars].sort(), lines }
    }

    it("stacked (default): each crossing's bars, and the stack's 12-month average", () => {
        expect(marks('')).toEqual({ bars: ['Holland', 'Lincoln'], lines: ['12mo avg'] })
    })

    it('lines (`?bm=l`): a line per crossing, no bars or average', () => {
        expect(marks('bm=l')).toEqual({ bars: [], lines: ['Holland', 'Lincoln'] })
    })
})
