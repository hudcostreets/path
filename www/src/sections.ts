/** Each page's sections (heading ids, in page order). DOM-free: the Worker imports it too.
 *
 *  The scroll spy (`useSectionSpy`, param mode) names the section in view as `?p=<id>` ("plot"), which, unlike a
 *  `#fragment`, reaches the server, so a link to a plot can unfurl with that plot's card (`specs/section-dogi.md`).
 *  `?s=` is taken (the home page's stations, `/airports`' stack-by). */
export const SECTION_KEY = 'p'

export const HOME_SECTIONS = ['rides', 'monthly', 'hourly', 'eve', 'eve-bars'] as const
export const STATION_SECTIONS = ['recovery', 'rides', 'rank', 'monthly', 'hourly', 'data'] as const
export const BT_SECTIONS = ['traffic', 'monthly', 'flow-map'] as const
export const AIRPORTS_SECTIONS = ['atd'] as const

/** A route's sections, for the spy. Listed rather than discovered from the DOM, so a deep link (`?p=`, or an older
 *  `#id`, which the spy moves into `?p=`) is recognized before its lazily-mounted section exists. One array per route,
 *  so the spy re-binds only when the route changes. */
export function routeSections(pathname: string): readonly string[] {
  if (pathname === '/') return HOME_SECTIONS
  if (pathname.startsWith('/station/')) return STATION_SECTIONS
  if (pathname === '/bt') return BT_SECTIONS
  if (pathname === '/airports') return AIRPORTS_SECTIONS
  return []
}
