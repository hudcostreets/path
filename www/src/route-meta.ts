/** Per-route `<title>` / description / `og:*` metadata: the single source of
 *  truth for both
 *  - build time: `routeMetaPlugin` (`../vite-route-meta.ts`) emits a
 *    `dist/<route>.html` copy of `index.html` per entry, so crawlers (which
 *    don't run JS) see route-specific tags; Cloudflare Pages serves
 *    `/bt` from `bt.html` with a 200 (and 308s `/bt/`, `/bt.html` → `/bt`),
 *  - run time: `useRouteMeta` keeps `document.title` + meta tags in sync on
 *    client-side navigation.
 *
 *  Pure data (no React / DOM imports): it's also loaded by `vite.config.ts`. */
import { STATION_INFO, type StationInfo } from "./stations"

export const ORIGIN = 'https://pa.hccs.dev'
const SITE_SUFFIX = ' – Hudson County Complete Streets'

export type RouteMeta = {
  path: string
  title: string
  description: string
  ogTitle: string
  ogImage: string
}

export const HOME: RouteMeta = {
  path: '/',
  title: `PATH Ridership Data${SITE_SUFFIX}`,
  description: 'Interactive plots of PATH ridership: daily/monthly/hourly per station, from PANYNJ monthly reports.',
  ogTitle: 'PATH Ridership Data',
  // Plotly-rendered by the `path-data months` DVX stage (1200×630), so it
  // stays fresh as new monthly data lands.
  ogImage: `${ORIGIN}/og.png`,
}

/** Templated metadata for a per-station page (slug + long-form title from
 *  `STATION_INFO`). No per-station image yet, so these fall back to the
 *  homepage's all-stations plot. */
export function stationMeta({ slug, title }: StationInfo): RouteMeta {
  return {
    path: `/station/${slug}`,
    title: `${title} – PATH Ridership${SITE_SUFFIX}`,
    description: `PATH ridership at ${title}: monthly weekday/weekend averages and recovery vs. pre-COVID, from PANYNJ monthly reports.`,
    ogTitle: `${title} PATH Station Ridership`,
    ogImage: HOME.ogImage,
  }
}

export const FILES: RouteMeta = {
  path: '/files',
  title: `PATH Data Files${SITE_SUFFIX}`,
  description: "PANYNJ's PATH ridership and bridge & tunnel reports (PDFs), and the data this site extracts from them: browse, preview, download.",
  ogTitle: 'PATH Data Files',
  ogImage: HOME.ogImage,
}

/** A `/files/<path>` page's metadata, named for the file or directory it shows. */
export function filesMeta(path: string): RouteMeta {
  const name = path.replace(/\/+$/, '').split('/').pop()
  return {
    ...FILES,
    path: `/files/${path}`,
    title: `${name} – ${FILES.title}`,
    description: `${path} · ${FILES.description}`,
    ogTitle: `${name} – ${FILES.ogTitle}`,
  }
}

/** A URL path's decoded form, or the path itself if it isn't validly encoded. */
function decodePath(path: string): string {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

export const ROUTE_METAS: RouteMeta[] = [
  HOME,
  {
    path: '/bt',
    title: `PANYNJ Bridge & Tunnel Traffic${SITE_SUFFIX}`,
    description: 'Interactive visualizations of monthly vehicle counts at the six PANYNJ bridges and tunnels (GWB, Lincoln, Holland, Bayonne, Goethals, Outerbridge), 2011–present.',
    ogTitle: 'PANYNJ Bridge & Tunnel Traffic',
    // Dedicated dark-mode preview (`scripts/capture-og.ts`, DVX-tracked as
    // `og-bt.png`). PNG beats JPG here — the plot is dominated by flat
    // stacked-bar regions that compress well as PNG (~55 KB vs ~220 KB JPG).
    ogImage: `${ORIGIN}/og-bt.png`,
  },
  {
    path: '/map',
    title: `PATH Ridership – Hourly Pie-Map${SITE_SUFFIX}`,
    description: 'Interactive map of PATH faregate entries (green) and exits (orange) per station, animated through 24 hours.',
    ogTitle: 'PATH Ridership – Hourly Pie-Map',
    // Dedicated preview with map tiles + station pies at 8-9am peak. JPG here
    // — the photo-like tile imagery dominates and cuts the file in half
    // vs. PNG (~244 KB vs ~522 KB).
    ogImage: `${ORIGIN}/og-map.jpg`,
  },
  {
    path: '/airports',
    title: `PANYNJ Airport Traffic${SITE_SUFFIX}`,
    description: 'Monthly passenger, flight, and for-hire-vehicle traffic at the PANYNJ airports (JFK, EWR, LGA, SWF), from PANYNJ Airport Traffic reports.',
    ogTitle: 'PANYNJ Airport Traffic',
    ogImage: HOME.ogImage,
  },
  {
    path: '/live',
    title: `PATH Trains, Live${SITE_SUFFIX}`,
    description: 'Every PATH train on a map, placed from the Port Authority\'s arrival predictions, updated every few seconds.',
    ogTitle: 'PATH Trains, Live',
    // A moment's trains on the map (`scripts/capture-og.ts`, DVX-tracked as `og-live.jpg`); JPG, as tiles dominate.
    ogImage: `${ORIGIN}/og-live.jpg`,
  },
  {
    path: '/station',
    title: `PATH Stations – PATH Ridership${SITE_SUFFIX}`,
    description: 'Per-station PATH ridership: history, recovery vs. pre-COVID, rank among the 13 stations, and hourly profiles.',
    ogTitle: 'PATH Stations',
    ogImage: HOME.ogImage,
  },
  ...STATION_INFO.map(stationMeta),
  {
    path: '/data',
    title: `Port Authority and NJ Transit Data${SITE_SUFFIX}`,
    description: 'Where to find each dataset: PATH ridership and live trains, bridge and tunnel traffic, and airport traffic from the Port Authority, beside NJ Transit’s rail data. What each covers, where it comes from, and links.',
    ogTitle: 'Port Authority and NJ Transit Data',
    ogImage: HOME.ogImage,
  },
  FILES,
]

const BY_PATH = new Map(ROUTE_METAS.map(m => [m.path, m]))

/** Metadata for a pathname (trailing slash ignored); unknown paths (incl.
 *  `/banner`) get the homepage's. `/files/<path>` pages are named for theirs. */
export function routeMeta(pathname: string): RouteMeta {
  const file = /^\/files\/(.+)$/.exec(pathname)
  if (file) return filesMeta(decodePath(file[1]))
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  return BY_PATH.get(path) ?? HOME
}

/** `og:url`: canonical, trailing-slash-free URL. */
export function ogUrl(meta: RouteMeta): string {
  return ORIGIN + meta.path
}
