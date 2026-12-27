import { useMemo, useRef } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { type ActionConfig, useActions } from "use-kbd"
import { jumpToSection } from "use-prms/sections"
import { routeSections } from "./sections"
import { useTheme } from "./ThemeContext"
import { show } from "./Toggle"

/** Section ids' names, for "Go to …" actions. */
const SECTION_NAMES: Record<string, string> = {
  rides: "Rides plot",
  monthly: "Monthly plot",
  hourly: "Hourly plot",
  eve: "Entries vs. exits map",
  'eve-bars': "Entry vs. exit disparity",
  recovery: "Recovery",
  rank: "Station rank",
  data: "Data",
  traffic: "Traffic plot",
  'flow-map': "Flow map",
  atd: "Airport traffic",
}

const PAGES: { path: string, label: string, keywords: string[] }[] = [
  { path: "/", label: "PATH ridership (home)", keywords: ["home", "path"] },
  { path: "/station", label: "Stations", keywords: ["station index", "stations"] },
  { path: "/map", label: "Pie map", keywords: ["map", "pie", "entries", "exits"] },
  { path: "/bt", label: "Bridge & Tunnel traffic", keywords: ["bridges", "tunnels", "b&t", "vehicles"] },
  { path: "/airports", label: "Airports", keywords: ["airports", "ewr", "jfk", "lga", "flights"] },
  { path: "/live", label: "Live trains", keywords: ["live", "trains", "map", "realtime", "arrivals"] },
  { path: "/data", label: "Data catalog", keywords: ["data", "datasets", "catalog", "sources", "njt", "nj transit"] },
  { path: "/files", label: "Data files", keywords: ["files", "data", "download", "pdf", "parquet", "reports"] },
]

const LINKS: { key: string, label: string, href: string, keywords: string[] }[] = [
  { key: "github", label: "GitHub repo", href: "https://github.com/hudcostreets/path", keywords: ["source", "code", "github"] },
  { key: "hccs", label: "Hudson County Complete Streets", href: "https://hudcostreets.org/panynj", keywords: ["hccs", "about"] },
]

/** App-wide actions (omnibar, shortcuts modal, hotkeys): theme, pages, the current page's sections, links. */
export function AppActions() {
  // `ThemeContext`'s setters aren't memoized; a ref keeps the actions (and their registration) stable.
  const current = useTheme()
  const theme = useRef(current)
  theme.current = current
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const actions = useMemo(() => {
    const a: Record<string, ActionConfig> = {
      'theme:cycle': {
        label: "Cycle theme (dark → light → system)",
        group: "Theme",
        keywords: ["theme", "mode", "dark", "light", "appearance", "color scheme"],
        defaultBindings: ["shift+t"],
        handler: () => theme.current.cycleTheme(),
      },
      'theme:dark': {
        label: "Dark mode",
        group: "Theme",
        keywords: ["theme", "mode", "dark", "night"],
        handler: () => theme.current.setTheme("dark"),
      },
      'theme:light': {
        label: "Light mode",
        group: "Theme",
        keywords: ["theme", "mode", "light", "day"],
        handler: () => theme.current.setTheme("light"),
      },
      'theme:system': {
        label: "System theme (follow OS)",
        group: "Theme",
        keywords: ["theme", "mode", "system", "auto", "os"],
        handler: () => theme.current.setTheme("system"),
      },
      'controls:show': {
        label: "Buttons: icons / text",
        group: "Controls",
        keywords: ["icons", "text", "labels", "buttons", "toggles"],
        defaultBindings: ["shift+i"],
        handler: show.toggle,
      },
    }
    for (const p of PAGES) {
      a[`page:${p.path}`] = {
        label: `Go to page: ${p.label}`,
        group: "Pages",
        keywords: [...p.keywords, "page", "go"],
        handler: () => navigate(p.path),
      }
    }
    routeSections(pathname).forEach((id, i) => {
      a[`section:${id}`] = {
        label: `Jump to ${SECTION_NAMES[id] ?? id}`,
        group: "Sections",
        keywords: [id, "section", "plot", "jump", "scroll"],
        defaultBindings: [`p ${i + 1}`],
        handler: () => jumpToSection(id),
      }
    })
    for (const l of LINKS) {
      a[`link:${l.key}`] = {
        label: `Open ${l.label}`,
        group: "Links",
        keywords: [...l.keywords, "link", "open"],
        handler: () => window.open(l.href, "_blank", "noopener"),
      }
    }
    return a
  }, [navigate, pathname])
  useActions(actions)
  return null
}
