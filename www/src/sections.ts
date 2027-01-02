/** Each page's sections (heading ids, in page order). DOM-free: the Worker imports it too.
 *
 *  The scroll spy (`useSectionSpy`, param mode) names the section in view as `?p=<code>` ("plot"; `SECTION_CODES`), which, unlike a
 *  `#fragment`, reaches the server, so a link to a plot can unfurl with that plot's card (`specs/done/section-dogi.md`).
 *  `?s=` is taken (the home page's stations, `/airports`' stack-by). */
export const SECTION_KEY = 'p'

export const HOME_SECTIONS = ['rides', 'monthly', 'hourly', 'eve', 'eve-bars'] as const
export const STATION_SECTIONS = ['recovery', 'rides', 'rank', 'monthly', 'hourly', 'data'] as const
export const BT_SECTIONS = ['traffic', 'monthly', 'flow-map'] as const
export const AIRPORTS_SECTIONS = ['atd'] as const

/** Each section's code in `?p=` (`?p=h`, the hourly plot). Unique across routes, so one table decodes any page's;
 *  the ids stay the headings' (and older `#id` links'). */
export const SECTION_CODES: Record<string, string> = {
  rides: 'r',
  monthly: 'm',
  hourly: 'h',
  eve: 'e',
  'eve-bars': 'b',
  recovery: 'c',
  rank: 'k',
  data: 'd',
  traffic: 't',
  'flow-map': 'f',
  atd: 'a',
}
const CODE_SECTIONS: Record<string, string> = Object.fromEntries(Object.entries(SECTION_CODES).map(([id, c]) => [c, id]))

/** A section's `?p=` value. */
export function sectionCode(id: string): string {
  return SECTION_CODES[id] ?? id
}

/** The section a `?p=` value names: a code, or an id (older links, `?p=hourly`, which the spy rewrites to the code). */
export function sectionId(value: string): string {
  return CODE_SECTIONS[value] ?? value
}

/** `search` with its `?p=` value as a code (an older link's `?p=hourly` → `?p=h`), the rest untouched. */
export function canonicalSectionSearch(search: string): string {
  return search.replace(
    new RegExp(`([?&]${SECTION_KEY}=)([^&#]*)`),
    (_, key: string, value: string) => key + encodeURIComponent(sectionCode(decodeURIComponent(value))),
  )
}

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
