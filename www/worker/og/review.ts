/** `GET /og/review`: every card kind in several views, each with the meta its page gets, for eyeballing a deploy. */
import { type HourlyData, hourlyCard } from './hourly'
import { cardOgMeta, pageCard } from './routes'
import { esc } from './svg'

/** Page URLs (path + query) whose cards to show. */
export const REVIEW_PAGES = [
    '/?p=hourly',
    '/?hx=w&p=hourly',
    '/?hg=d&p=hourly',
    '/?hg=d&hx=w&p=hourly',
    '/?hg=d&hx=w&ym=25-06,26-05&p=hourly',
    '/?hg=r&p=hourly',
    '/?hg=r&hx=w&p=hourly',
    '/?d=h&hd=x&hg=d&p=hourly',
    '/?s=go&hx=w&p=hourly',
    '/station/grove-street?p=hourly',
    '/station/grove-street?hx=w&p=hourly',
    '/station/wtc?hg=r&hx=w&p=hourly',
]

export function reviewPage(origin: string, data: HourlyData): Response {
    const items = REVIEW_PAGES.map(page => {
        const url = new URL(page, origin)
        const c = pageCard(url)
        if (!c) return `<li><code>${esc(page)}</code>: no card</li>`
        const og = cardOgMeta(url, c, hourlyCard(c.params, data).meta)
        return [
            '<li>',
            `<a href="${esc(og.url)}"><code>${esc(page)}</code></a>`,
            `<p><b>${esc(og.title)}</b><br>${esc(og.description)}</p>`,
            `<a href="${esc(og.image)}"><img src="${esc(og.image)}" width="600" height="315" loading="lazy"></a>`,
            '</li>',
        ].join('')
    })
    const html = [
        '<!doctype html><meta charset="utf-8"><title>OG cards</title>',
        '<style>body{font:14px system-ui;background:#0d1117;color:#e6edf3;margin:2em}a{color:#58a6ff}',
        'ul{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(620px,1fr));gap:2em}',
        'img{border:1px solid #30363d;display:block}p{max-width:600px}</style>',
        `<h1>OG cards</h1><ul>${items.join('')}</ul>`,
    ].join('')
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
}
