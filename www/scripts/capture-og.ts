#!/usr/bin/env -S npx tsx
/**
 * Capture 1200×630 `og:image`s by screenshotting live routes at
 * `?clean` (chrome hidden). Writes to `www/public/og-<slug>.png` (or `.jpg`,
 * per `format`); each output is DVX-tracked and referenced from
 * `src/route-meta.ts`.
 *
 * Playwright-based (vs. plotly-Python for `og.png`) because the target
 * routes render maps + Leaflet tiles + station pies — nontrivial to
 * reproduce server-side.
 *
 * Usage:
 *   npx tsx scripts/capture-og.ts               # default: /bt, /map and /live
 *   npx tsx scripts/capture-og.ts --port 8858
 *   npx tsx scripts/capture-og.ts --route /bt   # single route
 */
import { chromium, type Page } from '@playwright/test'
import { mkdirSync } from 'fs'
import { join, resolve } from 'path'

const args = process.argv.slice(2)
const arg = (name: string, fallback: string) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const PORT = parseInt(arg('--port', '8858'))
const OUT = resolve(arg('--out', 'public'))
const routeArg = args.indexOf('--route') >= 0 ? args[args.indexOf('--route') + 1] : null
const WIDTH = 1200
const HEIGHT = 630

type RouteSpec = {
  path: string
  slug: string  // og-<slug>.png
  // Selector to wait for before screenshotting — ensures the plot is rendered.
  readySelector: string
  // Additional wait after readiness so tiles + tweens settle.
  settleMs: number
  // Optional extra URL params (`?clean` is always included).
  extraParams?: string
  // JPG (q85) where map tiles dominate: about half PNG's size, no visible loss.
  format?: 'png' | 'jpg'
  // The card's own layout, styled in before the page's scripts lay it out (so a map fits its stations to the card).
  css?: string
  // Last touches once the page has settled, just before the screenshot.
  annotate?: (page: Page) => Promise<void>
}

/** When a snapshot card was taken, e.g. "Mon, Dec 28, 2026, 10:51 AM ET". */
function takenAt(): string {
  const when = new Date().toLocaleString('en-US', {
    timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  })
  return `${when} ET`
}

const ROUTES: RouteSpec[] = [
  {
    path: '/bt',
    slug: 'bt',
    // BTFlowMap uses Leaflet; wait for at least one crossing SVG to render.
    readySelector: '.leaflet-container',
    settleMs: 2500,
  },
  {
    path: '/map',
    slug: 'map',
    // Pie-map uses Leaflet + station-pie divIcons; wait for pies + tiles.
    readySelector: '.station-pie',
    settleMs: 2500,
    extraParams: '&ym=25-01,25-12',  // freeze the range so the preview is stable
  },
  {
    path: '/live',
    slug: 'live',
    // Trains placed from `/api/live`'s predictions; then the tiles settle.
    readySelector: '.live-train',
    settleMs: 2500,
    format: 'jpg',
    // The map fills the card, its trains a bit bigger, the title over its top left, and under it when the card was
    // taken (it's a snapshot, shown long after) and how many trains were running; no note, table or zoom buttons.
    // (`html`-prefixed: the page's own styles load later, with its chunk.)
    css: `
      html #root { width: 100%; max-width: none; }
      html .live-page { max-width: none; margin: 0; padding: 0; position: relative; }
      html .live-train span { width: 20px; height: 20px; margin: -3px; border-width: 3px; }
      html .live-map { aspect-ratio: auto; height: ${HEIGHT}px; max-height: none; border-radius: 0; }
      html .live-status, html .live-note, html .live-trains, html .leaflet-control-zoom { display: none !important; }
      html .og-caption {
        position: absolute; top: 98px; left: 24px; z-index: 1000; padding: 4px 14px; border-radius: 8px;
        background: rgba(26, 26, 46, .85); font-size: 1.4rem; font-variant-numeric: tabular-nums;
      }
      html.clean .live-page h1 { display: block !important; }
      html .live-page h1 {
        position: absolute; top: 22px; left: 24px; z-index: 1000; margin: 0; padding: 4px 14px; border-radius: 8px;
        background: rgba(26, 26, 46, .85); font-size: 2.6rem;
      }
    `,
    annotate: page => page.evaluate(when => {
      const trains = document.querySelectorAll('.live-train').length
      const caption = document.createElement('div')
      caption.className = 'og-caption'
      caption.textContent = `${when} · ${trains} trains`
      document.querySelector('.live-page')!.append(caption)
    }, takenAt()),
  },
]

const selected = routeArg
  ? ROUTES.filter(r => r.path === routeArg)
  : ROUTES

if (selected.length === 0) {
  console.error(`No route matched --route=${routeArg}. Options: ${ROUTES.map(r => r.path).join(', ')}`)
  process.exit(1)
}

mkdirSync(OUT, { recursive: true })

async function capture(spec: RouteSpec) {
  const url = `http://localhost:${PORT}${spec.path}?clean${spec.extraParams ?? ''}`
  console.log(`[${spec.slug}] ${url}`)
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({
      viewport: { width: WIDTH, height: HEIGHT },
      colorScheme: 'dark',
    })
    if (spec.css) {
      await page.addInitScript(css => document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style')
        style.textContent = css
        document.head.append(style)
      }), spec.css)
    }
    await page.goto(url, { waitUntil: 'load' })
    await page.waitForSelector(spec.readySelector, { timeout: 20_000 })
    await page.waitForTimeout(spec.settleMs)
    await spec.annotate?.(page)
    const jpg = spec.format === 'jpg'
    const out = join(OUT, `og-${spec.slug}.${jpg ? 'jpg' : 'png'}`)
    await page.screenshot({ path: out, fullPage: false, ...jpg ? { type: 'jpeg' as const, quality: 85 } : {} })
    console.log(`  → ${out}`)
  } finally {
    await browser.close()
  }
}

for (const spec of selected) {
  await capture(spec)
}
