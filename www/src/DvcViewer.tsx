import { fmtSize, type ViewerProps } from "@rdub/file-tree/react"
import { useQuery } from "@tanstack/react-query"
import { Fragment } from "react"
import { Link } from "react-router-dom"
import { currentPath, type DvxInfo } from "./dvx"
import { Tooltip } from "./Tooltip"

async function fetchInfo(path: string): Promise<DvxInfo> {
  const res = await fetch(`/api/dvx?path=${encodeURIComponent(path)}`)
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `HTTP ${res.status}`)
  return res.json()
}

/** A `<wbr>` after each `_`, where browsers don't break lines: a subject naming `avg_weekday_month_grouped` would otherwise
 *  widen the versions table past a phone's screen. (Not after `.`, which would split versions like `2024.11.0`.) */
const breakable = (text: string) =>
  text.split(/(?<=_)(?=.)/).map((s, i) => <Fragment key={i}>{i > 0 && <wbr />}{s}</Fragment>)

/** `/files/<path>.dvc`: how a DVX-tracked file is made (its `.dvc`), and its versions, each openable as of its commit. */
export default function DvcViewer({ path }: ViewerProps) {
  const file = currentPath(path).replace(/\.dvc$/, "")
  const { data, error } = useQuery({ queryKey: ["dvx", file], queryFn: () => fetchInfo(file) })
  if (error) return <p className="dvc-error">{error.message}</p>
  if (!data) return <p className="dvc-loading">Loading…</p>
  const gh = `https://github.com/${data.repo}`
  const name = file.slice(file.lastIndexOf("/") + 1)
  const n = data.versions.length + (data.uncommitted ? 1 : 0)
  return (
    <div className="dvc-viewer">
      <p className="dvc-summary">
        <Link to={`/files/${file}`}>{name}</Link>
        {" · "}{fmtSize(data.size)}
        {" · "}{data.git ? "committed to git (an import)" : "in the DVX cache"}
        {" · "}<a href={`${gh}/blob/main/${file}.dvc`}>on GitHub</a>
      </p>
      <pre className="dvc-spec">{data.dvc}</pre>
      <h2 className="dvc-versions-heading">{n} version{n === 1 ? "" : "s"}</h2>
      <table className="dvc-versions">
        <thead>
          <tr><th>date</th><th>commit</th><th className="dvc-num">size</th><th className="dvc-md5">md5</th></tr>
        </thead>
        <tbody>
          {data.uncommitted && (
            <tr>
              <td><Link to={`/files/${file}`}>uncommitted</Link></td>
              <td />
              <td className="dvc-num">{fmtSize(data.uncommitted.size)}</td>
              <td className="dvc-md5"><code>{data.uncommitted.md5.slice(0, 8)}</code></td>
            </tr>
          )}
          {data.versions.map((v, i) => {
            const sha = v.sha.slice(0, 7)
            const latest = i === 0 && !data.uncommitted
            return (
              <tr key={v.sha} className={v.missing ? "dvc-missing" : undefined}>
                <td className="dvc-date">
                  {v.missing
                    ? v.date.slice(0, 10)
                    : <Link to={latest ? `/files/${file}` : `/files/@${sha}/${file}`}>{v.date.slice(0, 10)}</Link>}
                  {latest && <span className="dvc-latest">latest</span>}
                  {v.missing && (
                    <Tooltip content="This version's bytes were never pushed to the DVX cache, so it can't be opened.">
                      <span className="dvc-unavailable" tabIndex={0}>unavailable</span>
                    </Tooltip>
                  )}
                </td>
                <td className="dvc-commit">
                  <a href={`${gh}/commit/${v.sha}`}><code>{sha}</code></a> <span className="dvc-subject">{breakable(v.subject)}</span>
                </td>
                <td className="dvc-num">{fmtSize(v.size)}</td>
                <td className="dvc-md5"><code>{v.md5.slice(0, 8)}</code></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
