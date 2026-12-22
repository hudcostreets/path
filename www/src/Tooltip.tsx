import { ReactElement, ReactNode, Ref, RefObject, cloneElement, isValidElement, useEffect, useLayoutEffect, useRef, useState } from "react"
import {
  useFloating,
  autoUpdate,
  offset,
  flip,
  shift,
  useHover,
  useFocus,
  useDismiss,
  useRole,
  useInteractions,
  useMergeRefs,
  FloatingPortal,
  arrow,
  FloatingArrow,
  Placement,
} from "@floating-ui/react"

export function Tooltip({ children, content, placement = "top" }: {
  children: ReactNode
  content: ReactNode
  placement?: Placement
}) {
  const [isOpen, setIsOpen] = useState(false)
  const arrowRef = useRef<SVGSVGElement>(null)
  const { refs, floatingStyles, context } = useFloating({
    open: isOpen,
    onOpenChange: setIsOpen,
    placement,
    whileElementsMounted: autoUpdate,
    middleware: [offset(8), flip(), shift({ padding: 8 }), arrow({ element: arrowRef })],
  })
  const hover = useHover(context, { move: false })
  const focus = useFocus(context)
  const dismiss = useDismiss(context)
  const role = useRole(context, { role: "tooltip" })
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, dismiss, role])
  // Keep the child's own handlers and ref (file-tree's controls have `onClick`s), alongside the tooltip's.
  const child = isValidElement(children) ? children as ReactElement<Record<string, unknown>> & { ref?: Ref<Element> } : null
  const ref = useMergeRefs([refs.setReference, child?.ref])

  return (
    <>
      {child
        ? cloneElement(child, { ref, ...getReferenceProps(child.props) })
        : <span ref={refs.setReference} {...getReferenceProps()}>{children}</span>
      }
      {isOpen && (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            style={floatingStyles}
            {...getFloatingProps()}
            className="fui-tooltip"
            data-pltly-keep-pin
          >
            {content}
            <FloatingArrow ref={arrowRef} context={context} fill="var(--tooltip-bg, #333)" />
          </div>
        </FloatingPortal>
      )}
    </>
  )
}

/** A tooltip over an element whose hover someone else tracks: use-kbd's `SpeedDial` (`TooltipRenderer`), which
 *  otherwise falls back to native `title`s. */
export function AnchorTooltip({ title, anchor, placement = "left" }: {
  title: string
  anchor: HTMLElement
  placement?: Placement
}) {
  const arrowRef = useRef<SVGSVGElement>(null)
  const { refs, floatingStyles, context } = useFloating({
    open: true,
    placement,
    whileElementsMounted: autoUpdate,
    middleware: [offset(8), flip(), shift({ padding: 8 }), arrow({ element: arrowRef })],
  })
  // Moving the pointer from one SpeedDial button to the next keeps this tooltip mounted with a new `anchor`.
  // `useFloating`'s `elements.reference` option keeps positioning against the first element it got, so set it here.
  useLayoutEffect(() => { refs.setReference(anchor) }, [refs, anchor])
  return (
    <FloatingPortal>
      <div ref={refs.setFloating} style={floatingStyles} className="fui-tooltip" role="tooltip" data-pltly-keep-pin>
        {title}
        <FloatingArrow ref={arrowRef} context={context} fill="var(--tooltip-bg, #333)" />
      </div>
    </FloatingPortal>
  )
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
