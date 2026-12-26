import { type ReactElement, type ReactNode, type RefObject, useEffect, useRef } from "react"
import {
  AnchorTooltip as TkAnchorTooltip,
  Tooltip as TkTooltip,
  TitleTooltip as TkTitleTooltip,
  type AnchorTooltipProps,
  type TooltipProps,
} from "tk-tooltip"

export { TooltipGroup } from "tk-tooltip"

/** Every tip keeps pltly's pinned trace (`data-pltly-keep-pin`: a click in it isn't a click outside the plot), and
 *  has an arrow. */
const KEEP_PIN = { 'data-pltly-keep-pin': '' }

/** tk-tooltip's `Tooltip` returns its `children` alone when there's no `content`, so its declared return type is React
 *  19's `ReactNode` (with `bigint` and `Promise`), which React 18's types don't accept as a component's. Until tk
 *  declares it as an element, say so here. */
const TkTip = TkTooltip as unknown as (props: TooltipProps) => ReactElement | null

export function Tooltip(props: TooltipProps) {
  return <TkTip arrow tipProps={KEEP_PIN} {...props} />
}

/** use-kbd's `SpeedDial` slot (`TooltipRenderer`), which otherwise falls back to native `title`s. */
export function AnchorTooltip(props: AnchorTooltipProps) {
  return <TkAnchorTooltip arrow tipProps={KEEP_PIN} {...props} />
}

/** use-kbd's `ShortcutsModal` slot (`TooltipComponent`). */
export function TitleTooltip(props: Omit<TooltipProps, 'content'> & { title: ReactNode }) {
  return <TkTitleTooltip arrow tipProps={KEEP_PIN} {...props} />
}

/** Moves third-party markup's native `title`s (slow, unstyled browser tooltips) under `ref` to `aria-label`s, as
 *  it renders: `@microlink/react-json-view` hardcodes `title="Copy to clipboard"` on its copy icons; Leaflet's zoom
 *  control, "Zoom in" / "Zoom out". */
export function useNoNativeTitles(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const strip = () => {
      for (const el of root.querySelectorAll('[title]')) {
        if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', el.getAttribute('title')!)
        el.removeAttribute('title')
      }
    }
    strip()
    const observer = new MutationObserver(strip)
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] })
    return () => observer.disconnect()
  }, [ref])
}

/** `children`, without native `title` tooltips (`useNoNativeTitles`). */
export function NoNativeTitles({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useNoNativeTitles(ref)
  return <div ref={ref}>{children}</div>
}

export function InfoTip({ children }: { children: ReactNode }) {
  return (
    <Tooltip content={children}>
      <span className="info-icon" tabIndex={0}>&#9432;</span>
    </Tooltip>
  )
}
