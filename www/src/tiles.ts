// Stadia Maps raster basemaps. Browser requests are authorized by domain (`*.hccs.dev`, `*.hudcostreets.org`;
// localhost needs nothing), so the site uses no API key. Stadia's allowlist takes only full domains and IPv4s, so a dev
// server reached by a bare tailnet name (`m3:8858`) gets 401s; there, `VITE_STADIA_API_KEY` (from the untracked
// `.env.development.local`, which Vite reads only for the dev server, never for builds) goes on each tile URL.
const devKey = import.meta.env.DEV ? import.meta.env.VITE_STADIA_API_KEY : undefined
const keyParam = devKey ? `?api_key=${devKey}` : ''
export const TILE_DARK = `https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}{r}.png${keyParam}`
export const TILE_LIGHT = `https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png${keyParam}`
export const TILE_MAX_ZOOM = 20

export const TILES_ATTR_HTML =
  '© <a href="https://stadiamaps.com/" target="_blank" rel="noopener">Stadia Maps</a> · '
  + '© <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> · '
  + '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
