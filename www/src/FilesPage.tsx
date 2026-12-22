import { type CellRenderer, FileTree, type ViewerActionCtx, type ViewerEntry } from "@rdub/file-tree/react"
import { ParquetViewer } from "@rdub/file-tree/renderers/parquet"
import { parquetRows } from "@rdub/file-tree/renderers/parquetRows"
import { PdfJsViewer } from "@rdub/file-tree/renderers/pdf"
import { HttpStore } from "@rdub/file-tree/stores/http"
import { useUrlPersistedState } from "@rdub/file-tree/url-state"
import { Link } from "react-router-dom"
import { AT, currentPath } from "./dvx"
import { Tooltip } from "./Tooltip"
import type { Entry } from "@rdub/file-tree"
import "./FilesPage.scss"

/** Served by the Worker (`worker/files.ts`): the DVX-tracked files, listed from their `.dvc`s, read from R2 by md5 (or, for
 *  the reports committed to git, from GitHub), and as of any commit that changed one, under `@<commit>/`. */
const store = HttpStore('/api/files', { describe: 'files' })

/** Links a file to its `.dvc` page (`DvcViewer`): how it's made, and its versions. */
function DvxBadge({ path }: { path: string }) {
  const dvc = `${currentPath(path)}.dvc`
  return (
    <Tooltip content={<><code>{dvc}</code>: how it's made, and its versions</>}>
      <Link className="dvx-badge" to={`/files/${dvc}`} aria-label={dvc}>dvx</Link>
    </Tooltip>
  )
}

/** Each file's name gets a `DvxBadge`. */
const renderCell: CellRenderer = ({ column, entry, defaultNode }) =>
  column === 'name' && !entry.isDir ? <>{defaultNode}<DvxBadge path={entry.key} /></> : defaultNode

/** Next to a file's download link: its `DvxBadge`, and on an old version (`@<commit>/…`), a link to the current one. */
function viewerActions({ path, entry }: ViewerActionCtx) {
  if (entry || path.endsWith('.dvc')) return null
  return <>
    {AT.test(path) && <Link className="files-latest" to={`/files/${currentPath(path)}`}>latest</Link>}
    <DvxBadge path={path} />
  </>
}

const viewers: readonly ViewerEntry<never>[] = [{ id: 'dvc', match: ({ ext }) => ext === 'dvc', load: () => import('./DvcViewer') }]

/** Files that open in place, below their listing row: all but `all.xlsx`, which has no viewer (its page is a hexdump). */
const expandable = (entry: Entry) => !entry.key.endsWith('.xlsx')

/** `/files/*`: browse, preview and download the reports this site is built from, and the data extracted from them. */
export default function FilesPage() {
  return (
    <div className="files-page">
      <h1>Data files</h1>
      <dl className="files-intro">
        <dt><code>data/</code></dt>
        <dd>
          PANYNJ's reports, as published: PATH monthly (2013–) and hourly (2017–) ridership, and bridge &amp; tunnel
          E-ZPass usage (2011–). Next to each, the parquet extracted from it, as printed (each report's own station
          names, and its subtotal rows); <code>all.pqt</code> (and <code>all.xlsx</code>) clean up and combine every month.
        </dd>
        <dt><code>www/public/</code></dt>
        <dd>What this site's plots read.</dd>
        <dt><span className="dvx-badge">dvx</span></dt>
        <dd>A file's <code>.dvc</code>: where it came from or how it's made, and each version since, viewable as it was.</dd>
      </dl>
      <FileTree store={store} routeBase="/files" home={{ href: '/', label: 'PATH' }} usePersistedState={useUrlPersistedState}
        parquetRenderer={ParquetViewer} pdfRenderer={PdfJsViewer} countRows={parquetRows} expandable={expandable} renderCell={renderCell}
        viewerActions={viewerActions} viewers={viewers} tooltipRenderer={Tooltip} />
      <p className="files-footer"><a href="/">← PATH ridership</a></p>
    </div>
  )
}
