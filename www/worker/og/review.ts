/** `GET /og/review`: every card kind in several views, each with the meta its page gets, for eyeballing a deploy. */
import { cardOgMeta, pageCard } from './routes'
import { drawCard } from './serve'
import { esc } from './svg'

/** Page URLs (path + query) whose cards to show. */
export const REVIEW_PAGES = [
    '/?p=h',
    '/?hx=w&p=h',
    '/?hg=d&p=h',
    '/?hg=d&hx=w&p=h',
    '/?hg=d&hx=w&ym=25-06,26-05&p=h',
    '/?hg=r&p=h',
    '/?hg=r&hx=w&p=h',
    '/?d=h&hd=x&hg=d&p=h',
    '/?s=go&hx=w&p=h',
    '/station/grove-street?p=h',
    '/station/grove-street?hx=w&p=h',
    '/station/wtc?hg=r&hx=w&p=h',
    '/?p=r',
    '/?m=t&p=r',
    '/?g=d&p=r',
    '/?g=d&m=t&t=p&p=r',
    '/?m=p&p=r',
    '/?g=d&m=p&p=r',
    '/?d=wsuh&g=d&rw&p=r',
    '/?s=go&t=p&p=r',
    '/station/grove-street?p=c',
    '/station/wtc?d=wsuh&rw&p=c',
    '/station/grove-street?p=r',
    '/station/grove-street?m=t&p=r',
    '/station/grove-street?p=k',
    '/station/harrison?d=w&p=k',
    '/bt?p=t',
    '/bt?g=v&t=r&p=t',
    '/bt?c=lh&p=t',
    '/bt?m=v&p=t',
    '/bt?m=v&g=v&c=g&p=t',
    '/bt?m=e&p=t',
    '/bt?p=m',
    '/bt?c=g&v=t&p=m',
    '/?p=m',
    '/?m=t&p=m',
    '/?d=wh&s=go&p=m',
    '/station/grove-street?p=m',
    '/?p=b',
    '/?ym=25-01,25-12&p=b',
    '/?d=su&s=-3w&p=b',
    '/?s=go&p=b',
]

export async function reviewPage(origin: string): Promise<Response> {
    const items = await Promise.all(REVIEW_PAGES.map(async page => {
        const url = new URL(page, origin)
        const c = pageCard(url)
        if (!c) return `<li><code>${esc(page)}</code>: no card</li>`
        const og = cardOgMeta(url, c, (await drawCard(c)).meta)
        return [
            '<li>',
            `<a href="${esc(og.url)}"><code>${esc(page)}</code></a>`,
            `<p><b>${esc(og.title)}</b><br>${esc(og.description)}</p>`,
            `<a href="${esc(og.image)}"><img src="${esc(og.image)}" width="600" height="315" loading="lazy"></a>`,
            '</li>',
        ].join('')
    }))
    const html = [
        '<!doctype html><meta charset="utf-8"><title>OG cards</title>',
        '<style>body{font:14px system-ui;background:#0d1117;color:#e6edf3;margin:2em}a{color:#58a6ff}',
        'ul{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(620px,1fr));gap:2em}',
        'img{border:1px solid #30363d;display:block}p{max-width:600px}</style>',
        `<h1>OG cards</h1><ul>${items.join('')}</ul>`,
    ].join('')
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
}
