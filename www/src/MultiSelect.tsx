import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react"

/** An option. */
export interface Item<T extends string> {
  value: T
  label?: string
  color?: string
  /** A page about the item; `renderLink` draws it at the row's end. */
  href?: string
}

/** A named set of values, toggled (or solo'd) as one tri-state row. Groups may overlap (a station on two lines). */
export interface Group<T extends string> {
  label: string
  values: readonly T[]
  color?: string
}

/** Groups listed above the items, under a heading ("Lines", "Regions"). */
export interface GroupSection<T extends string> {
  heading: string
  groups: readonly Group<T>[]
}

export interface MultiSelectProps<T extends string> {
  items: readonly Item<T>[]
  selected: readonly T[]
  onChange: (next: T[]) => void
  /** Plural noun: the summary's "All Stations", "No Stations", "3 Stations"; the item list's heading, under group
   *  sections. */
  label: string
  groupSections?: readonly GroupSection<T>[]
  /** Groups shown in the item list itself: each one's checkbox where its first member would be, its members indented
   *  under it (Weekend over Saturday and Sunday). For groups that partition some items; overlapping ones go in
   *  `groupSections`. */
  nestedGroups?: readonly Group<T>[]
  /** The summary's text, where it returns one (else "All …", "No …", the one item's label, or a count). */
  summary?: (selected: readonly T[]) => string | undefined
  disabled?: boolean
  /** An item's link, for items with an `href` (lets the app use its router's `Link`); default `<a>`. */
  renderLink?: (item: Item<T>) => ReactNode
  className?: string
}

/** A checkbox row: an item, or a group (tri-state). Its swatch and "only" link solo it. */
function Row({ label, color, checked, indeterminate = false, active = false, nested = false, link, onToggle, onSolo }: {
  label: string
  color?: string
  checked: boolean
  indeterminate?: boolean
  /** A fully selected group: tinted, with a border in its color. */
  active?: boolean
  /** A nested group's member, indented under its checkbox. */
  nested?: boolean
  link?: ReactNode
  onToggle: () => void
  onSolo: () => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate
  }, [indeterminate])
  const solo = (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    onSolo()
  }
  const className = ["dropdown-row", active && "group-active", nested && "nested"].filter(Boolean).join(" ")
  return (
    <div className={className} style={active && color ? { borderLeftColor: color } : undefined}>
      <label>
        <input ref={ref} type="checkbox" checked={checked} onChange={onToggle} />
        {color && <span className="color-swatch solo-target" style={{ backgroundColor: color }} onClick={solo} />}
        {label}
      </label>
      <span className="solo-link" onClick={solo}>only</span>
      {link}
    </div>
  )
}

/** A dropdown of checkboxes: items, and groups of them (tri-state), each with an "only" link that solos it. */
export function MultiSelect<T extends string>({
  items,
  selected,
  onChange,
  label,
  groupSections,
  nestedGroups,
  summary,
  disabled,
  renderLink = item => <a className="station-row-link" href={item.href}>↗</a>,
  className,
}: MultiSelectProps<T>) {
  const [isOpen, setIsOpen] = useState(false)
  const detailsRef = useRef<HTMLDetailsElement>(null)

  const itemLabel = (v: T) => items.find(i => i.value === v)?.label ?? v
  const allSelected = selected.length === items.length
  const noneSelected = selected.length === 0
  const summaryText = summary?.(selected) ?? (
    allSelected ? `All ${label}`
      : noneSelected ? `No ${label}`
        : selected.length === 1 ? itemLabel(selected[0])
          : `${selected.length} ${label}`
  )

  const toggle = (v: T) => onChange(selected.includes(v) ? selected.filter(s => s !== v) : [...selected, v])
  const groupRow = (group: Group<T>) => {
    const count = group.values.filter(v => selected.includes(v)).length
    const all = count === group.values.length
    return (
      <Row
        key={`group:${group.label}`}
        label={group.label}
        color={group.color}
        checked={all}
        indeterminate={count > 0 && !all}
        active={all}
        onToggle={() => onChange(all ? selected.filter(v => !group.values.includes(v)) : [...new Set([...selected, ...group.values])])}
        onSolo={() => onChange([...group.values])}
      />
    )
  }
  const itemRow = (item: Item<T>, nested?: boolean) => (
    <Row
      key={item.value}
      label={item.label ?? item.value}
      color={item.color}
      checked={selected.includes(item.value)}
      nested={nested}
      link={item.href !== undefined ? renderLink(item) : undefined}
      onToggle={() => toggle(item.value)}
      onSolo={() => onChange([item.value])}
    />
  )

  useEffect(() => {
    if (!isOpen) return
    const handleClickOutside = (e: globalThis.MouseEvent) => {
      if (detailsRef.current && !detailsRef.current.contains(e.target as Node)) {
        setIsOpen(false)
        detailsRef.current.open = false
      }
    }
    document.addEventListener('click', handleClickOutside)
    return () => document.removeEventListener('click', handleClickOutside)
  }, [isOpen])

  return (
    <details
      ref={detailsRef}
      className={["station-dropdown", disabled && "disabled", className].filter(Boolean).join(" ")}
      open={isOpen && !disabled}
      onToggle={(e) => {
        if (disabled) {
          e.preventDefault()
          ;(e.target as HTMLDetailsElement).open = false
          return
        }
        setIsOpen((e.target as HTMLDetailsElement).open)
      }}
    >
      <summary>{summaryText}</summary>
      <div className="station-list">
        <label className="select-all">
          <input type="checkbox" checked={allSelected} onChange={() => onChange(allSelected ? [] : items.map(i => i.value))} />
          {allSelected ? "Deselect All" : "Select All"}
        </label>
        {groupSections?.filter(s => s.groups.length > 0).map(s => (
          <div key={s.heading} className="group-section">
            <div className="group-heading">{s.heading}</div>
            {s.groups.map(groupRow)}
          </div>
        ))}
        <div className="group-section">
          {/* A heading separates the list from the group sections above; alone, it'd repeat the summary. */}
          {groupSections?.some(s => s.groups.length > 0) && <div className="group-heading">{label}</div>}
          {items.flatMap(item => {
            const group = nestedGroups?.find(g => g.values.includes(item.value))
            if (!group) return [itemRow(item)]
            const members = items.filter(i => group.values.includes(i.value))
            if (members[0] !== item) return []
            return [groupRow(group), ...members.map(m => itemRow(m, true))]
          })}
        </div>
      </div>
    </details>
  )
}
