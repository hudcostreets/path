/**
 * `/data`: where to find each dataset this site collects, and, from its peers' catalogs (`tk-catalog`), NJ TRANSIT's
 * rail and light rail data.
 */
import { useQueries } from '@tanstack/react-query'
import { useMemo } from 'react'
import { CatalogTable, type Catalog, fetchCatalog, mergeCatalogs, PeerFailed, useLinkedRow } from 'tk-catalog'
import 'tk-catalog/style.css'
import { CATALOG, PEER_MODES, PEERS } from './catalog'
import './DataPage.scss'

export default function DataPage() {
  const peers = useQueries({
    queries: PEERS.map(p => ({ queryKey: ['catalog', p.catalog], queryFn: () => fetchCatalog(p.catalog), staleTime: 10 * 60_000 })),
    combine: results => ({ catalogs: results.flatMap(r => r.data ? [r.data] : []) as Catalog[], failed: results.map(r => r.isError) }),
  })
  // This site's modes first, then its peers', each in `MODES` order: peers' sections load after, below
  const groups = useMemo(() => {
    const merged = mergeCatalogs(CATALOG, peers.catalogs, { peerModes: PEER_MODES })
    const own = (g: typeof merged[number]) => g.rows.some(r => r.own) ? 0 : 1
    return [...merged].sort((a, b) => own(a) - own(b))
  }, [peers.catalogs])
  // This site's rows are here from the first render
  useLinkedRow()
  return (
    <div className="data-page">
      <h1>Where to find the data</h1>
      <p className="data-intro">
        What this site collects from the Port Authority: PATH ridership and live trains, bridge and tunnel traffic,
        and airport traffic. What each dataset covers, where it comes from, and where to get it. Below, NJ TRANSIT’s
        rail and light rail data, from <a href="https://njt.hccs.dev/data">njt.hccs.dev</a>.
      </p>
      {peers.failed.map((f, i) => f && <PeerFailed key={PEERS[i].catalog} peer={PEERS[i]} />)}
      {groups.map(({ mode, rows }) => (
        <section key={mode.id} id={mode.id}>
          <h2>{mode.title}</h2>
          <CatalogTable rows={rows} />
        </section>
      ))}
      <p className="data-catalog-note">
        This list is also at <a href="/catalog.json">/catalog.json</a>, for other sites’ Data pages.
      </p>
      <p><a href="/">← PATH ridership</a></p>
    </div>
  )
}
