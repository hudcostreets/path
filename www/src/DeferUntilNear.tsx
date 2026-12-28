import { type ReactNode, useEffect, useRef, useState } from "react"

/** Renders `placeholder` until it comes within `margin` of the viewport (default: a viewport's height above or
 *  below), then `children`, for good. Keeps a below-the-fold section's code, data and images (e.g. the home page's
 *  stations map: Leaflet, its tiles, the hourly rows) off the page's first load. The placeholder should be as tall as
 *  what replaces it, so a deep link to a later section isn't shifted when it swaps in. */
export function DeferUntilNear({ placeholder, children, margin = '100% 0px' }: {
  placeholder: ReactNode
  children: ReactNode
  margin?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (near || !el) return
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setNear(true) }, { rootMargin: margin })
    observer.observe(el)
    return () => observer.disconnect()
  }, [near, margin])
  return near ? <>{children}</> : <div ref={ref}>{placeholder}</div>
}
