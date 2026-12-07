import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

export type MenuItem =
  | {
      label: string
      onSelect: () => void
      /** Asks once more before running (Delete for good). */
      confirm?: string
      danger?: boolean
      disabled?: boolean
    }
  | 'sep'

/**
 * The "⋯" button and its short list of actions. One per block, entry or bullet,
 * shown only while the pointer is over it, so the page stays calm.
 */
export function MoreMenu({ items, label }: { items: MenuItem[]; label: string }) {
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState<number | null>(null)
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) close()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  function close() {
    setOpen(false)
    setAsking(null)
  }

  return (
    <span className={`pe-more-menu${open ? ' is-open' : ''}`} ref={ref}>
      <button
        type="button"
        className="pe-gutter-button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => (open ? close() : setOpen(true))}
      >
        ⋯
      </button>
      {open && (
        <span className="pe-menu" role="menu">
          {items.map((item, index) => {
            if (item === 'sep') return <span key={index} className="pe-menu-sep" role="separator" />
            if (asking === index) {
              return (
                <span key={index} className="pe-menu-confirm">
                  <span>{item.confirm}</span>
                  <span className="pe-menu-confirm-row">
                    <button
                      type="button"
                      className="pe-danger"
                      onClick={() => {
                        close()
                        item.onSelect()
                      }}
                    >
                      {item.label.replace(/…$/, '')}
                    </button>
                    <button type="button" onClick={() => setAsking(null)}>
                      Cancel
                    </button>
                  </span>
                </span>
              )
            }
            return (
              <button
                key={index}
                type="button"
                role="menuitem"
                className={item.danger ? 'pe-danger' : undefined}
                disabled={item.disabled}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  if (item.confirm) {
                    setAsking(index)
                    return
                  }
                  close()
                  item.onSelect()
                }}
              >
                {item.label}
              </button>
            )
          })}
        </span>
      )}
    </span>
  )
}

type HandleProps = Record<string, unknown>

/**
 * A draggable thing on the page (block, entry, bullet, chip). `children` gets the
 * ref and style for the moving element and the props for its drag handle.
 */
export function Sortable({
  id,
  disabled,
  children,
}: {
  id: string
  disabled?: boolean
  children: (args: {
    setNodeRef: (el: HTMLElement | null) => void
    style: CSSProperties
    handleProps: HandleProps
    isDragging: boolean
  }) => ReactNode
}) {
  const s = useSortable({ id, disabled })
  const style: CSSProperties = {
    transform: CSS.Translate.toString(s.transform),
    transition: s.transition,
    position: 'relative',
    zIndex: s.isDragging ? 5 : undefined,
    opacity: s.isDragging ? 0.85 : undefined,
  }
  return (
    <>
      {children({
        setNodeRef: s.setNodeRef,
        style,
        handleProps: { ...s.attributes, ...s.listeners, ref: s.setActivatorNodeRef },
        isDragging: s.isDragging,
      })}
    </>
  )
}

/** The small handle + menu in the left margin of a block, entry or bullet. */
export function Gutter({
  handleProps,
  dragLabel,
  menu,
  menuLabel,
  className,
}: {
  handleProps?: HandleProps
  dragLabel: string
  menu?: MenuItem[]
  menuLabel: string
  className?: string
}) {
  return (
    <span className={`pe-gutter${className ? ` ${className}` : ''}`} contentEditable={false}>
      {handleProps && (
        <button
          type="button"
          className="pe-gutter-button pe-grip"
          aria-label={dragLabel}
          title={`${dragLabel} (drag, or focus and use the arrow keys)`}
          {...handleProps}
        >
          ⠿
        </button>
      )}
      {menu && menu.length > 0 && <MoreMenu items={menu} label={menuLabel} />}
    </span>
  )
}
