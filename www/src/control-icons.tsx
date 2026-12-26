/**
 * Icons for toggle options, at the plot toggles' size (20×16), drawn in `currentColor`. Each option keeps its text
 * label, shown instead when the site's toggles are set to text (`Toggle.tsx`'s `show`).
 *
 * Copied from hbt/www/src/components/control-icons.tsx@9ff13a3 (`EnterIcon`, `LeaveIcon`, `CarIcon`, `CrossingIcon`); `DayIcon`
 * and `WeekIcon` are path's.
 */
import type { ReactNode } from "react"

function Icon({ children, fill = false }: { children: ReactNode, fill?: boolean }) {
  return (
    <svg
      className="ctl-icon" viewBox="0 0 20 16" width={20} height={16} aria-hidden
      fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"
    >
      {children}
    </svg>
  )
}

/** Into the box (the station) */
export const EnterIcon = () => <Icon>
  <rect x="10.5" y="2" width="8" height="12" rx="1.5" opacity={0.6} />
  <path d="M1.5 8h13M11.5 5l3 3-3 3" />
</Icon>

/** Out of the box */
export const LeaveIcon = () => <Icon>
  <rect x="10.5" y="2" width="8" height="12" rx="1.5" opacity={0.6} />
  <path d="M14.5 8h-13M4.5 5l-3 3 3 3" />
</Icon>

/** Motor vehicles: a car */
export const CarIcon = () => <Icon>
  <path d="M2 11.5V9l2.2-4h11.6L18 9v2.5z" />
  <path d="M2 9h16" opacity={0.6} />
  <circle cx="5.5" cy="12.8" r="1.4" fill="currentColor" />
  <circle cx="14.5" cy="12.8" r="1.4" fill="currentColor" />
</Icon>

/** By crossing: routes across the river */
export const CrossingIcon = () => <Icon>
  <path d="M8 1c-1.8 2.3 1.8 4.7 0 7s1.8 4.7 0 7" opacity={0.5} />
  <path d="M1.5 4.5h15.5M14.8 2.5l2.2 2-2.2 2M1.5 11.5h15.5M14.8 9.5l2.2 2-2.2 2" />
</Icon>

/** A day, by hour: a clock face with its hands */
export const DayIcon = () => <Icon>
  <circle cx="10" cy="8" r="6.5" />
  <path d="M10 4.2V8l2.6 1.8" />
</Icon>

/** A week: a calendar page (two rings at the top), with a row of seven days */
export const WeekIcon = () => <Icon>
  <rect x="1.5" y="3" width="17" height="11.5" rx="1.5" />
  <path d="M6 1.3v3.2M14 1.3v3.2M1.5 7h17" />
  {[0, 1, 2, 3, 4, 5, 6].map(i => <circle key={i} cx={3.9 + i * 2.03} cy="10.7" r="0.7" fill="currentColor" stroke="none" />)}
</Icon>
