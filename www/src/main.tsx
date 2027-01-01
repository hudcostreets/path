import { MDXProvider } from "@mdx-js/react"
import A from "@rdub/base/a"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { HotkeysProvider, LookupModal, Omnibar, SequenceModal, ShortcutsModal, SpeedDial, type SpeedDialAction } from "use-kbd"
import { BrowserRouter, Routes, Route, useLocation, useNavigationType } from "react-router-dom"
import "use-kbd/styles.css"
import "tk-multi-select/style.css"
import "tk-toggle/style.css"
import "tk-tooltip/style.css"
import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.scss'
import './plot.scss'
import Body from './Body.mdx'
import { ControlStyleIcon, HccsIcon, GhIcon, ThemeCycleIcon, TrainIcon } from './speed-dial-icons'
import { AppActions } from './AppActions'
import { AnchorTooltip, TitleTooltip, TooltipGroup } from './Tooltip'
import { show } from './Toggle'
import { StationNavActions } from './StationIndex'
import { applyTheme, ThemeProvider, useTheme } from './ThemeContext'
import { useRouteMeta } from './useRouteMeta'
import { useSectionSpy, type SectionMode } from 'use-prms/sections'
import { canonicalSectionSearch, routeSections, SECTION_KEY, sectionCode, sectionId } from './sections'
import { useRevealAtSection } from './useRevealAtSection'

const Airports = lazy(() => import('./Airports'))
const BridgeTunnel = lazy(() => import('./BridgeTunnel'))
const BannerPage = lazy(() => import('./ABPBanner').then(m => ({ default: m.BannerPage })))
const StationsMap = lazy(() => import('./StationsMap'))
const StationPage = lazy(() => import('./StationPage'))
const StationsIndexPage = lazy(() => import('./StationPage').then(m => ({ default: m.StationsIndexPage })))
const FilesPage = lazy(() => import('./FilesPage'))
const LivePage = lazy(() => import('./LivePage'))
const DataPage = lazy(() => import('./DataPage'))

const components = {
  a: A,
}

const queryClient = new QueryClient()

const staticSpeedDialActions: SpeedDialAction[] = [
  {
    key: 'live',
    label: 'PATH trains, live',
    icon: <TrainIcon />,
    href: '/live',
  },
  {
    key: 'hccs',
    label: 'Hudson County Complete Streets',
    icon: <HccsIcon />,
    href: 'https://hudcostreets.org/panynj',
  },
  {
    key: 'github',
    label: 'GitHub',
    icon: <GhIcon />,
    href: 'https://github.com/hudcostreets/path',
  },
]

if (new URLSearchParams(window.location.search).has('clean')) {
  document.documentElement.classList.add('clean')
}

// Older links name their section by id (`?p=hourly`): show its code (`?p=h`) before the router reads the URL. Only
// that value changes, so the other params keep their form (`?hw`, `ym=25-06,26-05`).
{
  const search = canonicalSectionSearch(window.location.search)
  if (search !== window.location.search) history.replaceState(history.state, '', `${window.location.pathname}${search}${window.location.hash}`)
}

// Synchronously apply persisted/default theme before React's first paint so
// the page doesn't flash the wrong theme. ThemeProvider re-applies on mount.
{
  const stored = (localStorage.getItem('path-theme') ?? 'dark') as 'light' | 'dark' | 'system'
  const actual: 'light' | 'dark' = stored === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : stored
  applyTheme(actual)
}

/** Wraps the SpeedDial with live-state actions: the theme cycler (from ThemeContext, so the icon reflects the current
 *  theme), and toggles' icons/text (`Toggle.tsx`'s `show`). Both run their registered actions (`AppActions.tsx`), so
 *  their tips show those actions' hotkeys, as the user has bound them. */
function AppSpeedDial() {
  const { theme } = useTheme()
  const themeAction: SpeedDialAction = {
    key: 'theme',
    actionId: 'theme:cycle',
    label: `Theme: ${theme[0].toUpperCase()}${theme.slice(1)}, click to cycle`,
    icon: <ThemeCycleIcon theme={theme} />,
    keepOpen: true,
  }
  const to = show.useShow() === 'icons' ? 'text' : 'icons'
  const controlsAction: SpeedDialAction = {
    key: 'controls',
    actionId: 'controls:show',
    label: `Show button ${to}`,
    icon: <ControlStyleIcon to={to} />,
    keepOpen: true,
  }
  // The hide/show items name the dial: use-kbd's "Show button" would sit beside "Show button text/icons"
  return (
    <SpeedDial
      actions={[themeAction, controlsAction, ...staticSpeedDialActions]}
      chevronMode="badge"
      tabHandle="caret"
      hideLabel="Hide search button"
      showLabel="Show search button"
      TooltipRenderer={AnchorTooltip}
    />
  )
}

// Module constant: use-prms memoizes on the mode's identity.
const SECTION_MODE: SectionMode = { kind: 'param', key: SECTION_KEY, encode: sectionCode, decode: sectionId }

/** Effect-only wrapper: lands a deep link (`?p=h`, or an older `?p=hourly` / `#hourly`, which become `?p=h`) on its
 *  section, and names the section in view in `?p=` as the reader scrolls (`sections.ts`). */
function SectionSpy() {
  const location = useLocation()
  useSectionSpy({
    sections: routeSections(location.pathname),
    mode: SECTION_MODE,
    nav: { location, navType: useNavigationType() },
  })
  useRevealAtSection()
  return null
}

/** Effect-only wrapper: syncs `<title>` / meta tags to the current route. */
function RouteMeta() {
  useRouteMeta()
  return null
}

function NotFound() {
  return (
    <div style={{ maxWidth: 600, margin: '3em auto', padding: '0 1em', textAlign: 'center' }}>
      <h1 style={{ fontSize: '2.5rem', margin: '0.2em 0' }}>404</h1>
      <p style={{ fontSize: '1.1rem', margin: '0.5em 0 1.5em', color: '#aaa' }}>
        <code>{typeof window === 'undefined' ? '' : window.location.pathname}</code>{' '}
        isn't a page here.
      </p>
      <p><a href="/">← PATH ridership</a> · <a href="/bt">Bridge & Tunnel</a> · <a href="/map">Pie map</a> · <a href="/airports">Airports</a> · <a href="/station">Stations</a> · <a href="/live">Live trains</a> · <a href="/data">Data</a> · <a href="/files">Data files</a></p>
    </div>
  )
}

// A lazy chunk that won't load means a deploy replaced this build (a tab left open across it, or a load inside the
// seconds the deploy takes to reach the edges): reload into the new one, at most once a minute so a broken deploy
// can't loop.
window.addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem('preload-reload') ?? 0)
  if (Date.now() - last < 60_000) return
  sessionStorage.setItem('preload-reload', String(Date.now()))
  location.reload()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        {/* Once one tip is open, a neighbor's opens at once, so scanning a row of toggles or a legend doesn't wait at each */}
        <TooltipGroup>
        <HotkeysProvider>
          <BrowserRouter>
            <SectionSpy />
            <RouteMeta />
            <StationNavActions />
            <AppActions />
            <Routes>
              <Route path="/banner" element={
                <Suspense fallback={null}>
                  <BannerPage />
                </Suspense>
              } />
              <Route path="/bt" element={
                <Suspense fallback={<div className="loading" style={{ height: 450 }}>Loading...</div>}>
                  <BridgeTunnel />
                </Suspense>
              } />
              <Route path="/map" element={
                <Suspense fallback={<div className="loading" style={{ height: 450 }}>Loading...</div>}>
                  <StationsMap />
                </Suspense>
              } />
              <Route path="/live" element={
                <Suspense fallback={<div className="loading" style={{ height: 450 }}>Loading...</div>}>
                  <LivePage />
                </Suspense>
              } />
              <Route path="/airports" element={
                <Suspense fallback={<div className="loading" style={{ height: 450 }}>Loading...</div>}>
                  <Airports />
                </Suspense>
              } />
              <Route path="/station" element={
                <Suspense fallback={<div className="loading" style={{ height: 450 }}>Loading...</div>}>
                  <StationsIndexPage />
                </Suspense>
              } />
              <Route path="/station/:slug" element={
                <Suspense fallback={<div className="loading" style={{ height: 450 }}>Loading...</div>}>
                  <StationPage />
                </Suspense>
              } />
              <Route path="/data" element={
                <Suspense fallback={<div className="loading" style={{ height: 450 }}>Loading...</div>}>
                  <DataPage />
                </Suspense>
              } />
              <Route path="/files/*" element={
                <Suspense fallback={<div className="loading" style={{ height: 450 }}>Loading...</div>}>
                  <FilesPage />
                </Suspense>
              } />
              <Route index element={
                <MDXProvider components={components}>
                  <Body />
                </MDXProvider>
              } />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </BrowserRouter>
          <Omnibar />
          <SequenceModal />
          {/* SpeedDial's "Shortcuts" builtin calls `ctx.openModal()`, which
              the `ShortcutsModal` listens for — without this it noops. */}
          <ShortcutsModal TooltipComponent={TitleTooltip} />
          {/* `LookupModal` registers the `__hotkeys:lookup` action +
              its default `meta+shift+k` binding; without it that key
              combo (and the "Key lookup" search-by-action-name modal)
              is unbound. */}
          <LookupModal />
          <AppSpeedDial />
        </HotkeysProvider>
        </TooltipGroup>
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
)
