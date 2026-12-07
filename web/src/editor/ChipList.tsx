import { Fragment, useState } from 'react'
import { rectSortingStrategy, SortableContext } from '@dnd-kit/sortable'
import { moveInList } from './blocks'
import { Sortable } from './Menu'
import { SortList } from './sort'

/** "a, b; c" → ["a", "b", "c"]: typing or pasting a list adds each one. */
function splitChips(raw: string): string[] {
  return raw
    .split(/\s*[,;·•|]\s*|\n/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

function dedupe(values: string[]): string[] {
  const seen = new Set<string>()
  return values.filter((v) => {
    const key = v.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

type Props = {
  values: string[]
  onChange: (values: string[]) => void
  /** "skill", "technology": used in labels. */
  noun: string
  /** Unique per list, so drag ids never clash. */
  idPrefix: string
  /**
   * Inside a shared drag area (skill groups move chips between groups), the parent
   * owns the DndContext; the list only declares its sortable items.
   */
  shared?: boolean
}

/**
 * A list of short items printed as "a · b · c". On the page each one is a chip:
 * click to change it, × to remove, drag to reorder, "+" to add (commas add several).
 */
export function ChipList({ values, onChange, noun, idPrefix, shared = false }: Props) {
  const [editingAt, setEditingAt] = useState<number | null>(null)
  const [text, setText] = useState('')
  const ids = values.map((_, i) => `${idPrefix}::${i}`)

  function start(index: number) {
    setEditingAt(index)
    setText(index >= 0 ? values[index] : '')
  }

  function commit(keepAdding: boolean) {
    const parts = splitChips(text)
    if (editingAt === null) return
    if (editingAt === -1) {
      if (parts.length) onChange(dedupe([...values, ...parts]))
    } else {
      const next = [...values]
      next.splice(editingAt, 1, ...parts)
      onChange(dedupe(next))
    }
    setText('')
    setEditingAt(keepAdding && editingAt === -1 && parts.length ? -1 : null)
  }

  const input = (
    <input
      className="pe-chip-input"
      autoFocus
      aria-label={editingAt === -1 ? `New ${noun}` : `Change ${noun}`}
      placeholder={editingAt === -1 ? `Add a ${noun}` : undefined}
      value={text}
      size={Math.max(8, text.length + 1)}
      onChange={(event) => setText(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          commit(true)
        } else if (event.key === 'Escape') {
          setEditingAt(null)
          setText('')
        } else if (event.key === ',' && editingAt === -1) {
          event.preventDefault()
          commit(true)
        }
      }}
      onBlur={() => commit(false)}
    />
  )

  const chips = values.map((value, index) => (
    <Fragment key={ids[index]}>
      {index > 0 && <span className="pe-chip-sep"> · </span>}
      {editingAt === index ? (
        input
      ) : (
        <Sortable id={ids[index]}>
          {({ setNodeRef, style, handleProps }) => (
            <span ref={setNodeRef} style={style} className="pe-chip" {...handleProps}>
              <span
                className="pe-chip-text"
                role="button"
                tabIndex={0}
                title={`Change this ${noun}`}
                onClick={() => start(index)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') start(index)
                }}
              >
                {value}
              </span>
              <button
                type="button"
                className="pe-chip-remove"
                aria-label={`Remove ${value}`}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => onChange(values.filter((_, i) => i !== index))}
              >
                ×
              </button>
            </span>
          )}
        </Sortable>
      )}
    </Fragment>
  ))

  const body = (
    <span className="pe-chips">
      {chips}
      {editingAt === -1 ? (
        <>
          {values.length > 0 && <span className="pe-chip-sep"> · </span>}
          {input}
        </>
      ) : (
        <button type="button" className="pe-chip-add" onClick={() => start(-1)}>
          + {values.length ? 'Add' : `Add a ${noun}`}
        </button>
      )}
    </span>
  )

  if (shared) {
    return (
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        {body}
      </SortableContext>
    )
  }
  return (
    <SortList ids={ids} wrap onMove={(from, to) => onChange(moveInList(values, from, to))}>
      {body}
    </SortList>
  )
}
