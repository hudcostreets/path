import { describe, expect, it } from 'vitest'
import { hourlyParams } from './hourly'
import { cardPageUrl, cardQuery, cardUrl, pageCard, parseCardUrl, routeOgMeta } from './routes'

const O = 'http://localhost:8859'
const page = (path: string) => new URL(path, O)

/** A page URL's card and page URLs, or `null` without a card. */
function urls(path: string): [string, string] | null {
    const c = pageCard(page(path))
    return c && [cardUrl(O, c), cardPageUrl(O, c)]
}

describe('pageCard', () => {
    it('cards the hourly section, with its params canonical (defaults dropped, sorted, others ignored)', () => {
        expect(urls('/?hx=w&hg=d&ym=25-06,26-05&p=h&y=2020')).toEqual([
            `${O}/og/hourly.png?hg=d&hx=w&ym=25-06,26-05`,
            `${O}/?hg=d&hx=w&p=h&ym=25-06,26-05`,
        ])
        expect(urls('/?hg=s&hd=n&hx=d&p=h')).toEqual([`${O}/og/hourly.png`, `${O}/?p=h`])
        // Older links name the section by id.
        expect(urls('/?p=hourly')).toEqual([`${O}/og/hourly.png`, `${O}/?p=h`])
        expect(urls('/?s=go&d=h&hd=x&p=h')).toEqual([
            `${O}/og/hourly.png?d=h&hd=x&s=go`,
            `${O}/?d=h&hd=x&p=h&s=go`,
        ])
    })

    it('keeps `hw` (Sat/Sun apart) only where the view can split its weekend: 24h, by day type, weekend selected', () => {
        expect([
            urls('/?hw&hg=d&p=h'),
            urls('/?hw=&hg=d&d=weh&p=h'),
            urls('/station/grove-street?hw&p=h'),
            urls('/?hw&hg=d&hx=w&p=h'),
            urls('/?hw&hg=r&p=h'),
            urls('/?hw&hg=d&d=wh&p=h'),
        ]).toEqual([
            [`${O}/og/hourly.png?hg=d&hw`, `${O}/?hg=d&hw&p=h`],
            [`${O}/og/hourly.png?d=weh&hg=d&hw`, `${O}/?d=weh&hg=d&hw&p=h`],
            [`${O}/og/hourly.png?hw&st=grove-street`, `${O}/station/grove-street?hw&p=h`],
            [`${O}/og/hourly.png?hg=d&hx=w`, `${O}/?hg=d&hx=w&p=h`],
            [`${O}/og/hourly.png?hg=r`, `${O}/?hg=r&p=h`],
            [`${O}/og/hourly.png?d=wh&hg=d`, `${O}/?d=wh&hg=d&p=h`],
        ])
    })

    it('keeps `hm` (mode) where the view allows it and it isn\'t the default; `ho` (order) where its kind is the view\'s', () => {
        expect([
            urls('/?hm=l&p=h'),
            urls('/?hm=s&p=h'),
            urls('/?hg=d&hm=s&p=h'),
            urls('/?hg=r&hm=s&p=h'),
            urls('/?ho=s3&p=h'),
            urls('/?hg=d&ho=s3&p=h'),
        ]).toEqual([
            [`${O}/og/hourly.png?hm=l`, `${O}/?hm=l&p=h`],
            [`${O}/og/hourly.png`, `${O}/?p=h`],
            [`${O}/og/hourly.png?hg=d`, `${O}/?hg=d&p=h`],
            [`${O}/og/hourly.png?hg=r&hm=s`, `${O}/?hg=r&hm=s&p=h`],
            [`${O}/og/hourly.png?ho=s3`, `${O}/?ho=s3&p=h`],
            [`${O}/og/hourly.png?hg=d`, `${O}/?hg=d&p=h`],
        ])
    })

    it('on a station page: the station from the path, its own `hg` default, no `ym` or `s`', () => {
        expect(urls('/station/grove-street?p=h&ym=25-06,26-05&s=w')).toEqual([
            `${O}/og/hourly.png?st=grove-street`,
            `${O}/station/grove-street?p=h`,
        ])
        // BY STATION isn't offered there; the page shows day types.
        expect(urls('/station/grove-street?hg=s&p=h')).toEqual([
            `${O}/og/hourly.png?st=grove-street`,
            `${O}/station/grove-street?p=h`,
        ])
        expect(urls('/station/wtc/?hg=r&hx=w&p=h')).toEqual([
            `${O}/og/hourly.png?hg=r&hx=w&st=wtc`,
            `${O}/station/wtc?hg=r&hx=w&p=h`,
        ])
    })

    it('cards the monthly plot: `s`, `d`, and `m` where it\'s total (percent of 2019 leaves the plot at avg)', () => {
        expect([
            urls('/?p=m'),
            urls('/?p=monthly&m=t&s=go&hx=w&ym=25-06,26-05'),
            urls('/?m=p&d=wh&p=m'),
            urls('/?m=a&d=wsu&p=m'),
        ]).toEqual([
            [`${O}/og/monthly.png`, `${O}/?p=m`],
            [`${O}/og/monthly.png?m=t&s=go`, `${O}/?m=t&p=m&s=go`],
            [`${O}/og/monthly.png?d=wh`, `${O}/?d=wh&p=m`],
            [`${O}/og/monthly.png`, `${O}/?p=m`],
        ])
    })

    it('a station page\'s monthly plot: the station from the path, no `s`', () => {
        expect(urls('/station/grove-street?p=m&m=t&s=w&d=w')).toEqual([
            `${O}/og/monthly.png?d=w&m=t&st=grove-street`,
            `${O}/station/grove-street?d=w&m=t&p=m`,
        ])
    })

    it('cards the entries-vs-exits bars: `s`, `d`, `ym`', () => {
        expect([
            urls('/?p=b'),
            urls('/?p=eve-bars&ym=25-01,25-12&s=-3w&d=su&hx=w&m=t'),
        ]).toEqual([
            [`${O}/og/eve-bars.png`, `${O}/?p=b`],
            [`${O}/og/eve-bars.png?d=e&s=-3w&ym=25-01,25-12`, `${O}/?d=e&p=b&s=-3w&ym=25-01,25-12`],
        ])
    })

    it('no card: no section, an uncarded or foreign section, an unknown station', () => {
        expect([
            urls('/?hx=w'),
            urls('/?p=rides'),
            urls('/?p=e'),
            urls('/bt?p=h'),
            urls('/bt?p=m'),
            urls('/station/nowhere?p=h'),
            urls('/station/grove-street?p=b'),
        ]).toEqual([null, null, null, null, null, null, null])
    })
})

describe('parseCardUrl', () => {
    it('round-trips a card query', () => {
        const cards = {
            hourly: ['hg=d&hx=w&ym=25-06,26-05', 'hg=r&hx=w&st=wtc', 'd=h&hd=x&s=go', 'hg=d&hw', 'hw&st=wtc', 'hm=l&ho=s3', 'hg=r&hm=s&ho=r1', ''],
            monthly: ['', 'd=wh&m=t&s=go', 'm=t&st=wtc'],
            'eve-bars': ['', 'd=e&s=-3w&ym=25-01,25-12'],
        }
        for (const [kind, qs] of Object.entries(cards)) {
            const parsed = qs.map(q => {
                const c = parseCardUrl(new URL(`/og/${kind}.png?${q}`, O))
                return c && [c.kind, cardQuery(c)]
            })
            expect(parsed).toEqual(qs.map(q => [kind, q]))
        }
    })

    it('rejects an unknown kind or station, or a station page\'s card it lacks', () => {
        expect([
            parseCardUrl(new URL('/og/rides.png', O)),
            parseCardUrl(new URL('/og/hourly.png?st=nowhere', O)),
            parseCardUrl(new URL('/og/eve-bars.png?st=wtc', O)),
            parseCardUrl(new URL('/og/eve-bars.svg', O)),
        ]).toEqual([null, null, null, null])
    })
})

describe('routeOgMeta', () => {
    it("points a route's static meta at the request's origin", () => {
        expect(routeOgMeta(page('/bt?p=traffic'))).toEqual({
            title: 'PANYNJ Bridge & Tunnel Traffic',
            description: 'Interactive visualizations of monthly vehicle counts at the six PANYNJ bridges and tunnels (GWB, Lincoln, Holland, Bayonne, Goethals, Outerbridge), 2011–present.',
            image: `${O}/og-bt.png`,
            url: `${O}/bt`,
        })
    })
})

describe('hourlyParams', () => {
    it('decodes the page params as the page does', () => {
        expect(hourlyParams(new URLSearchParams('hg=d&hx=w&ym=25-06,26-05&d=wh'))).toEqual({
            station: undefined,
            groupBy: 'daytype',
            direction: 'entry',
            week: true,
            stations: [
                'Christopher Street', '9th Street', '14th Street', '23rd Street', '33rd Street', 'WTC', 'Newark',
                'Harrison', 'Journal Square', 'Grove Street', 'Exchange Place', 'Newport', 'Hoboken',
            ],
            dayTypes: ['weekday', 'holiday'],
            splitWeekend: false,
            ym: { from: '2025-06', to: '2026-05' },
            mode: null,
            order: null,
        })
    })
})
