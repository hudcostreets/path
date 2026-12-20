import { Link } from "react-router-dom"
import type { Item } from "tk-multi-select"
import { displayName as stationDisplayName } from "./stations"
import { Tooltip } from "./Tooltip"

/** "Grove Street page →" link, shown next to a pinned station's filter badge. */
export function StationPageLink({ to, station }: { to: string, station: string }) {
  return (
    <Link className="station-page-link" to={to} data-pltly-keep-pin>
      <span className="station-page-link-name">{stationDisplayName(station)} </span>page →
    </Link>
  )
}

/** A station picker row's "↗" link to its page (`MultiSelect`'s `renderLink`). */
export function stationRowLink({ value, label, href }: Item<string>) {
  const name = label ?? value
  return (
    <Tooltip content={`${name} station page`} placement="right">
      <Link className="station-row-link" to={href!} aria-label={`${name} station page`}>↗</Link>
    </Tooltip>
  )
}
