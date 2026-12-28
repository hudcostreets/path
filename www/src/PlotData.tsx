import { Suspense, lazy, useState } from "react"
import { isDark } from "./plot-utils"
import { NoNativeTitles } from "./Tooltip"

/** The JSON viewer is ~120KB (~33KB gzipped), for a drawer most visitors never open: it loads when the drawer first
 *  opens, and stays mounted after. */
const ReactJsonView = lazy(() => import('@microlink/react-json-view'))

/** A collapsed "Plot data" drawer showing a plot's data as a JSON tree. */
export function PlotData({ src }: { src: object }) {
  const [opened, setOpened] = useState(false)
  return (
    <details onToggle={e => { if (e.currentTarget.open) setOpened(true) }}>
      <summary>Plot data</summary>
      {opened &&
        <Suspense fallback={<div className="loading">Loading…</div>}>
          <NoNativeTitles>
            <ReactJsonView
              src={src}
              theme={isDark() ? "monokai" : "rjv-default"}
              displayDataTypes={false}
              displayArrayKey={true}
              name={false}
              displayObjectSize
              enableClipboard
              quotesOnKeys={false}
            />
          </NoNativeTitles>
        </Suspense>
      }
    </details>
  )
}
