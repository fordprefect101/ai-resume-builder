import { useState } from 'react'
import type { ResumeItem, ResumePayload } from '../types/resume'
import { plainText } from './marks'
import { markedContent, newEntryFields, removedPoints } from './points'
import type { PageEditor } from './usePageEditing'

function entryName(item: ResumeItem): string {
  for (const field of ['title', 'name', 'degree', 'role']) {
    const value = item[field]
    if (typeof value === 'string' && value.trim()) {
      const at = [item.company, item.institution, item.organization].find(
        (v) => typeof v === 'string' && v.trim()
      )
      return at ? `${value} · ${at}` : value
    }
  }
  return 'Untitled entry'
}

type Props = {
  payload: ResumePayload
  editor: PageEditor
  disabled: boolean
  onJump: (section: string) => void
}

/**
 * Left panel in Edit: the sections on the page (jump to one, move it), and what is
 * in the master resume but not on this page, with "Add back" and "Delete for good".
 */
export function SectionsPanel({ payload, editor, disabled, onJump }: Props) {
  const [confirm, setConfirm] = useState<string | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [newFields, setNewFields] = useState<Record<string, string>>({})
  const { sections } = payload.inventory
  const order = payload.resume.sectionOrder.filter((key) => sections[key])
  const included = payload.resume.includedIds

  const offPage = order.flatMap((section) =>
    (sections[section]?.items ?? [])
      .filter((item) => item.id && !(included[section] ?? []).includes(item.id))
      .map((item) => ({ section, item }))
  )
  const itemName = (section: string, itemId: string) => {
    const item = sections[section]?.items.find((i) => i.id === itemId)
    return item ? entryName(item) : section
  }
  const offPoints = removedPoints(payload).filter(
    (p) => p.section && (included[p.section] ?? []).includes(p.itemId ?? '')
  )

  const deleteButton = (key: string, run: () => void) =>
    confirm === key ? (
      <span className="pe-inline-confirm">
        <button type="button" className="pe-danger" disabled={disabled} onClick={run}>
          Delete for good
        </button>
        <button type="button" onClick={() => setConfirm(null)}>
          Cancel
        </button>
      </span>
    ) : (
      <button
        type="button"
        className="pe-link-button"
        disabled={disabled}
        onClick={() => setConfirm(key)}
      >
        Delete…
      </button>
    )

  return (
    <nav className="pe-panel" aria-label="Sections">
      <h2 className="pe-panel-heading">On this page</h2>
      <ol className="pe-section-list">
        {order.map((key, index) => {
          const count = (included[key] ?? []).length
          return (
            <li key={key} className={count === 0 ? 'is-empty' : undefined}>
              <button type="button" className="pe-section-name" onClick={() => onJump(key)}>
                {sections[key].title}
                <span className="pe-count">{count}</span>
              </button>
              <span className="pe-section-move">
                <button
                  type="button"
                  aria-label={`Add an entry to ${sections[key].title}`}
                  title="Add an entry"
                  disabled={disabled || key === 'skills'}
                  onClick={() => {
                    setAdding(key)
                    setNewFields({})
                  }}
                >
                  +
                </button>
                <button
                  type="button"
                  aria-label={`Move ${sections[key].title} up`}
                  disabled={disabled || index === 0}
                  onClick={() => editor.moveSection(key, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Move ${sections[key].title} down`}
                  disabled={disabled || index === order.length - 1}
                  onClick={() => editor.moveSection(key, 1)}
                >
                  ↓
                </button>
              </span>
              {adding === key && (
                <form
                  className="pe-add-form"
                  onSubmit={(event) => {
                    event.preventDefault()
                    const fields = Object.fromEntries(
                      newEntryFields(key).map(([field]) => [field, (newFields[field] ?? '').trim()])
                    )
                    if (Object.values(fields).some((v) => !v)) return
                    setAdding(null)
                    void editor.addEntry(key, fields)
                  }}
                >
                  {newEntryFields(key).map(([field, label], n) => (
                    <input
                      key={field}
                      aria-label={label}
                      placeholder={label}
                      autoFocus={n === 0}
                      required
                      value={newFields[field] ?? ''}
                      onChange={(event) =>
                        setNewFields((current) => ({ ...current, [field]: event.target.value }))
                      }
                    />
                  ))}
                  <span className="pe-inline-confirm">
                    <button type="submit" className="pe-primary">
                      Add
                    </button>
                    <button type="button" onClick={() => setAdding(null)}>
                      Cancel
                    </button>
                  </span>
                </form>
              )}
            </li>
          )
        })}
      </ol>

      <h2 className="pe-panel-heading">In your master resume, not on this page</h2>
      {offPage.length === 0 && offPoints.length === 0 ? (
        <p className="pe-panel-note">
          Nothing here yet. When you remove an entry or bullet, it waits here so you can add it back.
        </p>
      ) : (
        <ul className="pe-off-list">
          {offPage.map(({ section, item }) => (
            <li key={`${section}/${item.id}`}>
              <span className="pe-off-text">
                <span className="pe-off-kind">{sections[section].title}</span>
                {entryName(item)}
              </span>
              <span className="pe-off-actions">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => void editor.act({ type: 'restore_item', section, itemId: item.id })}
                >
                  Add back
                </button>
                {deleteButton(`item:${item.id}`, () => {
                  setConfirm(null)
                  void editor.act({ type: 'delete_item', section, itemId: item.id })
                })}
              </span>
            </li>
          ))}
          {offPoints.map((point) => (
            <li key={point.id}>
              <span className="pe-off-text">
                <span className="pe-off-kind">
                  Bullet · {itemName(point.section ?? '', point.itemId ?? '')}
                </span>
                {plainText(markedContent(point))}
              </span>
              <span className="pe-off-actions">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => void editor.act({ type: 'restore_point', pointId: point.id })}
                >
                  Add back
                </button>
                {deleteButton(`point:${point.id}`, () => {
                  setConfirm(null)
                  void editor.act({ type: 'delete_point', pointId: point.id })
                })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </nav>
  )
}
