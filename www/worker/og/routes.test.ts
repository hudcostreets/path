import { describe, expect, it } from 'vitest'
import { hourlyCardQuery, hourlyParams } from './hourly'
import { cardPageUrl, cardUrl, pageCard, parseCardUrl, routeOgMeta } from './routes'

const O = 'http://localhost:8859'
const page = (path: string) => new URL(path, O)

/** A page URL's card and page URLs, or `null` without a card. */
function urls(path: string): [string, string] | null {
    const c = pageCard(page(path))
    return c && [cardUrl(O, c), cardPageUrl(O, c)]
}

describe('pageCard', () => {
    it('cards the hourly section, with its params canonical (defaults dropped, sorted, others ignored)', () => {
        expect(urls('/?hx=w&hg=d&ym=25-06,26-05&p=hourly&y=2020')).toEqual([
            `${O}/og/hourly.png?hg=d&hx=w&ym=25-06,26-05`,
            `${O}/?hg=d&hx=w&p=hourly&ym=25-06,26-05`,
        ])
        expect(urls('/?hg=s&hd=n&hx=d&p=hourly')).toEqual([`${O}/og/hourly.png`, `${O}/?p=hourly`])
        expect(urls('/?s=go&d=h&hd=x&p=hourly')).toEqual([
            `${O}/og/hourly.png?d=h&hd=x&s=go`,
            `${O}/?d=h&hd=x&p=hourly&s=go`,
        ])
    })

    it('keeps `hw` (Sat/Sun apart) only where the view can split its weekend: 24h, by day type, weekend selected', () => {
        expect([
            urls('/?hw&hg=d&p=hourly'),
            urls('/?hw=&hg=d&d=weh&p=hourly'),
            urls('/station/grove-street?hw&p=hourly'),
            urls('/?hw&hg=d&hx=w&p=hourly'),
            urls('/?hw&hg=r&p=hourly'),
            urls('/?hw&hg=d&d=wh&p=hourly'),
        ]).toEqual([
            [`${O}/og/hourly.png?hg=d&hw`, `${O}/?hg=d&hw&p=hourly`],
            [`${O}/og/hourly.png?d=weh&hg=d&hw`, `${O}/?d=weh&hg=d&hw&p=hourly`],
            [`${O}/og/hourly.png?hw&st=grove-street`, `${O}/station/grove-street?hw&p=hourly`],
            [`${O}/og/hourly.png?hg=d&hx=w`, `${O}/?hg=d&hx=w&p=hourly`],
            [`${O}/og/hourly.png?hg=r`, `${O}/?hg=r&p=hourly`],
            [`${O}/og/hourly.png?d=wh&hg=d`, `${O}/?d=wh&hg=d&p=hourly`],
        ])
    })

    it('keeps `hm` (mode) where the view allows it and it isn\'t the default; `ho` (order) where its kind is the view\'s', () => {
        expect([
            urls('/?hm=l&p=hourly'),
            urls('/?hm=s&p=hourly'),
            urls('/?hg=d&hm=s&p=hourly'),
            urls('/?hg=r&hm=s&p=hourly'),
            urls('/?ho=s3&p=hourly'),
            urls('/?hg=d&ho=s3&p=hourly'),
        ]).toEqual([
            [`${O}/og/hourly.png?hm=l`, `${O}/?hm=l&p=hourly`],
            [`${O}/og/hourly.png`, `${O}/?p=hourly`],
            [`${O}/og/hourly.png?hg=d`, `${O}/?hg=d&p=hourly`],
            [`${O}/og/hourly.png?hg=r&hm=s`, `${O}/?hg=r&hm=s&p=hourly`],
            [`${O}/og/hourly.png?ho=s3`, `${O}/?ho=s3&p=hourly`],
            [`${O}/og/hourly.png?hg=d`, `${O}/?hg=d&p=hourly`],
        ])
    })

    it('on a station page: the station from the path, its own `hg` default, no `ym` or `s`', () => {
        expect(urls('/station/grove-street?p=hourly&ym=25-06,26-05&s=w')).toEqual([
            `${O}/og/hourly.png?st=grove-street`,
            `${O}/station/grove-street?p=hourly`,
        ])
        // BY STATION isn't offered there; the page shows day types.
        expect(urls('/station/grove-street?hg=s&p=hourly')).toEqual([
            `${O}/og/hourly.png?st=grove-street`,
            `${O}/station/grove-street?p=hourly`,
        ])
        expect(urls('/station/wtc/?hg=r&hx=w&p=hourly')).toEqual([
            `${O}/og/hourly.png?hg=r&hx=w&st=wtc`,
            `${O}/station/wtc?hg=r&hx=w&p=hourly`,
        ])
    })

    it('no card: no section, an uncarded or foreign section, an unknown station', () => {
        expect([
            urls('/?hx=w'),
            urls('/?p=rides'),
            urls('/bt?p=hourly'),
            urls('/station/nowhere?p=hourly'),
        ]).toEqual([null, null, null, null])
    })
})

describe('parseCardUrl', () => {
    it('round-trips a card query', () => {
        for (const q of ['hg=d&hx=w&ym=25-06,26-05', 'hg=r&hx=w&st=wtc', 'd=h&hd=x&s=go', 'hg=d&hw', 'hw&st=wtc', 'hm=l&ho=s3', 'hg=r&hm=s&ho=r1', '']) {
            const c = parseCardUrl(new URL(`/og/hourly.png?${q}`, O))
            expect(c && hourlyCardQuery(c.params)).toBe(q)
        }
    })

    it('rejects an unknown kind or station', () => {
        expect([
            parseCardUrl(new URL('/og/rides.png', O)),
            parseCardUrl(new URL('/og/hourly.png?st=nowhere', O)),
        ]).toEqual([null, null])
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
