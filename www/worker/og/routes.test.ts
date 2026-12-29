import { describe, expect, it } from 'vitest'
import { DAY_TYPE_ORDER } from '../../src/hourly-view'
import { ridesOrderParam } from '../../src/rides-modes'
import { hourlyParams } from './hourly'
import { cardPageUrl, cardQuery, cardUrl, pageCard, parseCardUrl, routeOgMeta } from './routes'

const O = 'http://localhost:8859'
/** `?ro`: day types bottom to top. */
const RO_D = ridesOrderParam.encode({ kind: 'd', order: [...DAY_TYPE_ORDER].reverse() })!
/** `?ro`: stations in reverse. */
const RO_S = ridesOrderParam.encode({ kind: 's', order: [...ridesOrderParam.decode('s0')!.order].reverse() })!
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

    it('cards the monthly plot: `s`, `d`, `m` where it\'s total (percent of 2019 leaves the plot at avg), `ma` where it\'s not every year, and `mv` (a bare one, from the old Hues toggle, as `hues`); drops an old `mm` (lines, gone)', () => {
        expect([
            urls('/?p=m'),
            urls('/?p=monthly&m=t&s=go&hx=w&ym=25-06,26-05'),
            urls('/?m=p&d=wh&p=m'),
            urls('/?m=a&d=wsu&p=m'),
            urls('/?p=m&mm=l&m=t'),
            urls('/?mm=g&p=m'),
            urls('/?p=m&ma=5&mm=l'),
            urls('/?ma=a&p=m'),
            urls('/?p=m&mv'),
            urls('/?p=m&mv=2012+000000+2026+ffffff'),
        ]).toEqual([
            [`${O}/og/monthly.png`, `${O}/?p=m`],
            [`${O}/og/monthly.png?m=t&s=go`, `${O}/?m=t&p=m&s=go`],
            [`${O}/og/monthly.png?d=wh`, `${O}/?d=wh&p=m`],
            [`${O}/og/monthly.png`, `${O}/?p=m`],
            [`${O}/og/monthly.png?m=t`, `${O}/?m=t&p=m`],
            [`${O}/og/monthly.png`, `${O}/?p=m`],
            [`${O}/og/monthly.png?ma=5`, `${O}/?ma=5&p=m`],
            [`${O}/og/monthly.png`, `${O}/?p=m`],
            [`${O}/og/monthly.png?mv=hues`, `${O}/?mv=hues&p=m`],
            [`${O}/og/monthly.png?mv=2012+000000+2026+ffffff`, `${O}/?mv=2012+000000+2026+ffffff&p=m`],
        ])
    })

    it('a station page\'s monthly plot: the station from the path, no `s`', () => {
        expect(urls('/station/grove-street?p=m&m=t&s=w&d=w&mm=l')).toEqual([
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

    it('cards the rides plot: `m`, `g`, `t`, `s`, `d`; `rm`, `ro`, `rw` where the view takes them; recovery\'s `b`, `x`', () => {
        expect([
            urls('/?p=r'),
            urls('/?p=rides&m=t&g=d&t=p&rm=l&s=go&hx=w'),
            urls('/?m=p&t=p&b=1&x=w&rm=l&p=r'),
            urls('/?b=1&x=w&rm=s&p=r'),
            urls('/?m=t&rm=s&p=r'),
            urls('/?g=d&rw&p=r'),
            urls('/?rw&d=wh&g=d&p=r'),
            urls('/?rw&p=r'),
            urls(`/?g=d&ro=${RO_D}&p=r`),
            urls(`/?ro=${RO_D}&p=r`),
            urls(`/?ro=${RO_S}&p=r`),
        ]).toEqual([
            [`${O}/og/rides.png`, `${O}/?p=r`],
            [`${O}/og/rides.png?g=d&m=t&rm=l&s=go&t=p`, `${O}/?g=d&m=t&p=r&rm=l&s=go&t=p`],
            [`${O}/og/rides.png?b=1&m=p&x=w`, `${O}/?b=1&m=p&p=r&x=w`],
            [`${O}/og/rides.png?rm=s`, `${O}/?p=r&rm=s`],
            [`${O}/og/rides.png?m=t`, `${O}/?m=t&p=r`],
            [`${O}/og/rides.png?g=d&rw`, `${O}/?g=d&p=r&rw`],
            [`${O}/og/rides.png?d=wh&g=d`, `${O}/?d=wh&g=d&p=r`],
            [`${O}/og/rides.png`, `${O}/?p=r`],
            [`${O}/og/rides.png?g=d&ro=${RO_D}`, `${O}/?g=d&p=r&ro=${RO_D}`],
            [`${O}/og/rides.png`, `${O}/?p=r`],
            [`${O}/og/rides.png?ro=${RO_S}`, `${O}/?p=r&ro=${RO_S}`],
        ])
    })

    it("a station page's rides, recovery and rank plots: by day type, the station from the path", () => {
        expect([
            urls('/station/grove-street?p=r&m=p&g=s&s=go&b=1&rm=s'),
            urls('/station/grove-street?p=r&m=t&rm=l&t=p&rw'),
            urls(`/station/grove-street?p=r&ro=${RO_D}`),
            urls('/station/wtc?d=wsuh&rw&m=t&t=p&p=c'),
            urls('/station/wtc?p=recovery'),
            urls('/station/harrison?d=w&rw&m=t&p=k'),
        ]).toEqual([
            [`${O}/og/rides.png?st=grove-street`, `${O}/station/grove-street?p=r`],
            [`${O}/og/rides.png?m=t&rm=l&rw&st=grove-street&t=p`, `${O}/station/grove-street?m=t&p=r&rm=l&rw&t=p`],
            [`${O}/og/rides.png?ro=${RO_D}&st=grove-street`, `${O}/station/grove-street?p=r&ro=${RO_D}`],
            [`${O}/og/recovery.png?d=weh&rw&st=wtc`, `${O}/station/wtc?d=weh&p=c&rw`],
            [`${O}/og/recovery.png?st=wtc`, `${O}/station/wtc?p=c`],
            [`${O}/og/rank.png?d=w&st=harrison`, `${O}/station/harrison?d=w&p=k`],
        ])
    })

    it("cards `/bt`'s traffic and by-month plots (`bt-` kinds): the params each view reads", () => {
        expect([
            urls('/bt?p=t'),
            urls('/bt?p=traffic&g=v&t=r&c=lh&v=at&l=h'),
            urls('/bt?m=v&t=r&g=v&p=t'),
            urls('/bt?m=e&g=v&t=r&v=t&c=g&p=t'),
            urls('/bt?c=&v=&p=t'),
            urls('/bt?p=m'),
            urls('/bt?p=monthly&c=g&v=t&m=v&g=v'),
            urls('/bt?p=t&bm=l&t=r'),
            urls('/bt?p=t&m=v&bm=l'),
            urls('/bt?p=m&mm=l&bm=l'),
            urls('/bt?p=m&ma=0'),
        ]).toEqual([
            [`${O}/og/bt-traffic.png`, `${O}/bt?p=t`],
            [`${O}/og/bt-traffic.png?c=hl&g=v&t=r&v=ta`, `${O}/bt?c=hl&g=v&p=t&t=r&v=ta`],
            [`${O}/og/bt-traffic.png?g=v&m=v`, `${O}/bt?g=v&m=v&p=t`],
            [`${O}/og/bt-traffic.png?c=g&m=e`, `${O}/bt?c=g&m=e&p=t`],
            [`${O}/og/bt-traffic.png`, `${O}/bt?p=t`],
            [`${O}/og/bt-monthly.png`, `${O}/bt?p=m`],
            [`${O}/og/bt-monthly.png?c=g&v=t`, `${O}/bt?c=g&p=m&v=t`],
            [`${O}/og/bt-traffic.png?bm=l&t=r`, `${O}/bt?bm=l&p=t&t=r`],
            [`${O}/og/bt-traffic.png?m=v`, `${O}/bt?m=v&p=t`],
            [`${O}/og/bt-monthly.png`, `${O}/bt?p=m`],
            [`${O}/og/bt-monthly.png?ma=0`, `${O}/bt?ma=0&p=m`],
        ])
    })

    it('no card: no section, an uncarded or foreign section, an unknown station', () => {
        expect([
            urls('/?hx=w'),
            urls('/?p=e'),
            urls('/?p=c'),
            urls('/?p=k'),
            urls('/?p=t'),
            urls('/bt?p=h'),
            urls('/bt?p=f'),
            urls('/bt/x?p=t'),
            urls('/station/nowhere?p=h'),
            urls('/station/grove-street?p=b'),
            urls('/station/grove-street?p=t'),
        ]).toEqual([null, null, null, null, null, null, null, null, null, null, null])
    })
})

describe('parseCardUrl', () => {
    it('round-trips a card query', () => {
        const cards = {
            hourly: ['hg=d&hx=w&ym=25-06,26-05', 'hg=r&hx=w&st=wtc', 'd=h&hd=x&s=go', 'hg=d&hw', 'hw&st=wtc', 'hm=l&ho=s3', 'hg=r&hm=s&ho=r1', ''],
            monthly: ['', 'd=wh&m=t&s=go', 'm=t&st=wtc', 'ma=3&st=wtc', 'mv=hues', 'ma=0&mv=viridis_r&st=wtc', 'mv=2012+000000+2026+ffffff'],
            'eve-bars': ['', 'd=e&s=-3w&ym=25-01,25-12'],
            rides: ['', 'g=d&m=t&rm=l&s=go&t=p', 'b=1&m=p&x=w', 'm=t&st=wtc', 'g=d&rw', `ro=${RO_S}`],
            recovery: ['st=wtc', 'd=weh&rw&st=grove-street'],
            rank: ['st=harrison', 'd=w&st=harrison'],
            'bt-traffic': ['', 'c=hl&g=v&t=r&v=ta', 'g=v&m=v', 'c=g&m=e', 'bm=l&t=r'],
            'bt-monthly': ['', 'c=g&v=t', 'c=g&mv=hues', 'ma=10'],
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
            parseCardUrl(new URL('/og/flow-map.png', O)),
            parseCardUrl(new URL('/og/hourly.png?st=nowhere', O)),
            parseCardUrl(new URL('/og/eve-bars.png?st=wtc', O)),
            parseCardUrl(new URL('/og/recovery.png', O)),
            parseCardUrl(new URL('/og/rank.png', O)),
            parseCardUrl(new URL('/og/traffic.png', O)),
            parseCardUrl(new URL('/og/bt-traffic.png?st=wtc', O)),
            parseCardUrl(new URL('/og/eve-bars.svg', O)),
        ]).toEqual([null, null, null, null, null, null, null, null])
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
