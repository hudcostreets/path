/**
 * This site's data, in `tk-catalog`'s format: shown on its Data page (`/data`), and served at `/catalog.json` (by the
 * Worker, CORS-open) for other sites' Data pages. A dataset's `id` is its anchor (`/data#<id>`), which other sites link
 * to: once published, keep it.
 */
import type { Catalog, Mode, Peer } from 'tk-catalog'

const SHEET = 'https://docs.google.com/spreadsheets/d/1HMrVNcRzYryUtI5mnPc5K5hrt2UT1w78MwzexXinqys/edit'
const REPO = 'https://github.com/hudcostreets/path'

export const CATALOG: Catalog = {
  version: 1,
  site: { id: 'pa', name: 'Port Authority data', url: 'https://pa.hccs.dev/', data: 'https://pa.hccs.dev/data' },
  holders: {
    explorer: { name: 'NJ Ridership Explorer', url: 'https://njridership.jimmybot.com/' },
  },
  datasets: [
    {
      id: 'path-monthly',
      mode: 'path',
      what: 'Riders entering each station, each month: the total, and the average weekday, Saturday, Sunday and holiday',
      covers: 'January 2012 to the latest report, all 13 stations',
      source: 'The Port Authority’s monthly ridership reports',
      holder: 'here',
      links: [
        { label: 'Charts', href: '/' },
        { label: 'Parquet', href: '/files/data/all.pqt' },
        { label: 'Excel', href: '/files/data/all.xlsx' },
        { label: 'Google Sheet', href: SHEET },
      ],
    },
    {
      id: 'path-hourly',
      mode: 'path',
      what: 'Entries and exits at each station, by hour: the average weekday, Saturday, Sunday and holiday, each month',
      covers: '2017 to the latest report, all 13 stations',
      source: 'The Port Authority’s hourly ridership reports',
      holder: 'here',
      links: [
        { label: 'Charts', href: '/?p=h' },
        { label: 'Map', href: '/map' },
        { label: 'Parquet', href: '/files/www/public/hourly.pqt' },
      ],
    },
    {
      id: 'path-live',
      mode: 'path',
      what: 'Every station’s next trains, every 10 seconds, archived each minute; and every train, placed on the line from them',
      covers: 'Since December 27, 2026, all 13 stations',
      source: 'The Port Authority’s RidePATH arrival predictions',
      holder: 'here',
      links: [
        { label: 'Live map', href: '/live' },
        { label: 'Trains API', href: '/api/live/trains' },
        { label: 'How it works', href: `${REPO}/blob/main/specs/live-trains.md` },
      ],
    },
    {
      id: 'path-reports',
      mode: 'path',
      what: 'The Port Authority’s monthly and hourly ridership reports, as published (PDF)',
      covers: 'Monthly reports from 2012, hourly from 2013',
      source: 'The Port Authority',
      holder: 'here',
      links: [
        { label: 'Files', href: '/files/data' },
      ],
    },
    {
      id: 'path-explorer',
      mode: 'path',
      what: 'The Port Authority’s reports, and PATH’s federal transit database (NTD) files, as published',
      covers: 'Monthly reports 2012–2026; NTD files back to 1997',
      source: 'The Port Authority; the Federal Transit Administration',
      holder: 'explorer',
      links: [
        { label: 'Files', href: 'https://github.com/jimmybot/njtransit-ridership/tree/trunk/data/raw/path-2026-12-14' },
      ],
    },
    {
      id: 'bt-traffic',
      mode: 'bridges-tunnels',
      what: 'Vehicles crossing each Port Authority bridge and tunnel, each month: automobiles, buses and trucks; and the share paying by E-ZPass',
      covers: '2011 to the latest report: the George Washington, Bayonne and Goethals bridges, the Outerbridge Crossing, and the Lincoln and Holland tunnels',
      source: 'The Port Authority’s traffic and E-ZPass usage reports',
      holder: 'here',
      links: [
        { label: 'Charts', href: '/bt' },
        { label: 'Traffic', href: '/files/data/bt/traffic.pqt' },
        { label: 'E-ZPass', href: '/files/data/bt/ezpass.pqt' },
        { label: 'Reports', href: '/files/data' },
      ],
    },
    {
      id: 'airports-traffic',
      mode: 'airports',
      what: 'Passengers, flights, freight and mail at each Port Authority airport, each month; and how passengers get there: taxis, for-hire vehicles, buses, parking, AirTrain',
      covers: 'Flights from 2000, ground transportation from 1977, to the latest month: Newark, JFK, LaGuardia and Stewart',
      source: 'The Port Authority’s Airport Traffic Dashboard',
      holder: 'here',
      links: [
        { label: 'Charts', href: '/airports' },
        { label: 'Flights', href: '/files/www/public/atd-flights.pqt' },
        { label: 'Ground', href: '/files/www/public/atd-ground.pqt' },
      ],
    },
  ],
}

/** Other sites whose catalogs `/data` shows beside this one's */
export const PEERS: Peer[] = [
  { catalog: 'https://njt.hccs.dev/catalog.json', data: 'https://njt.hccs.dev/data' },
]

/** Peers' modes `/data` shows: rail, beside PATH. Not njt's own `path` rows, which this catalog replaces. */
export const PEER_MODES: Mode[] = ['commuter-rail', 'light-rail']
