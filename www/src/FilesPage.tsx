import { FileTree } from "@rdub/file-tree/react"
import { ParquetViewer } from "@rdub/file-tree/renderers/parquet"
import { HttpStore } from "@rdub/file-tree/stores/http"
import "./FilesPage.scss"

/** Served by the Worker (`worker/files.ts`): the DVX-tracked files, listed from their `.dvc`s and read from R2 by md5. */
const store = HttpStore('/api/files', { describe: 'files' })

/** `/files/*`: browse, preview and download the reports this site is built from, and the data extracted from them. */
export default function FilesPage() {
  return (
    <div className="files-page">
      <h1>Data files</h1>
      <dl className="files-intro">
        <dt><code>data/</code></dt>
        <dd>
          PANYNJ's reports, as published: PATH monthly (2013–) and hourly (2017–) ridership, and bridge &amp; tunnel
          E-ZPass usage (2011–). Next to each, the parquet extracted from it; <code>all.pqt</code> (and{' '}
          <code>all.xlsx</code>) combine every month.
        </dd>
        <dt><code>www/public/</code></dt>
        <dd>What this site's plots read.</dd>
      </dl>
      <FileTree store={store} routeBase="/files" home={{ href: '/', label: 'PATH' }} parquetRenderer={ParquetViewer} />
      <p className="files-footer"><a href="/">← PATH ridership</a></p>
    </div>
  )
}
