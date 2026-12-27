import { MODES, parseCatalog } from 'tk-catalog'
import { describe, expect, test } from 'vitest'
import { CATALOG } from './catalog'

describe('CATALOG', () => {
  test('is a catalog tk-catalog reads whole: relative links resolve against the site', () => {
    const resolved = {
      ...CATALOG,
      datasets: CATALOG.datasets.map(d => ({ ...d, links: d.links.map(l => ({ ...l, href: new URL(l.href, CATALOG.site.url).href })) })),
    }
    expect(parseCatalog(JSON.parse(JSON.stringify(CATALOG)))).toEqual(resolved)
  })

  test('ids, by mode', () => {
    expect(MODES.map(m => [m.id, CATALOG.datasets.filter(d => d.mode === m.id).map(d => d.id)]).filter(([, ids]) => ids.length)).toEqual([
      ['path', ['path-monthly', 'path-hourly', 'path-live', 'path-reports', 'path-explorer']],
      ['bridges-tunnels', ['bt-traffic']],
      ['airports', ['airports-traffic']],
    ])
  })

  test('every holder is here or listed', () => {
    expect(CATALOG.datasets.filter(d => d.holder !== 'here').map(d => [d.id, d.holder in CATALOG.holders])).toEqual([['path-explorer', true]])
  })
})
