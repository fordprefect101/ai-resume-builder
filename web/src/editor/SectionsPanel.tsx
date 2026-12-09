import { useState } from 'react'
import type { ResumeItem, ResumePayload } from '../types/resume'
import { templateById } from '../templates/templates'
import { AddEntry } from './AddEntry'
import { blockCount, blockTitle, isCustomSection, moveInList, pageBlocks } from './blocks'
import { plainText } from './marks'
import { Sortable } from './Menu'
import { markedContent, removedPoints } from './points'
import { SortList } from './sort'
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
  onJump: (block: string) => void
}

/**
 * Left panel in Edit: an outline of the page (drag to reorder, eye to hide, click
 * to jump), "+ Add section", and, folded away, what is in the master resume but
 * not on this page.
 */
export function SectionsPanel({ payload, editor, disabled, onJump }: Props) {
  const { editing } = editor
  const [confirm, setConfirm] = useState<string | null>(null)
  const [adding, setAdding] = useState<'menu' | 'custom' | string | null>(null)
  const [customName, setCustomName] = useState('')
  const { sections } = payload.inventory
  const template = templateById(payload.templateId)
  const order = pageBlocks(payload, template)
  const hidden = new Set(payload.resume.hiddenBlocks ?? [])
  const included = payload.resume.includedIds

  // The outline lists what is (or can be) on the page; empty built-in sections wait
  // under "+ Add section" so the list stays short.
  const rows = order.filter(
    (key) => key === 'summary' || key === 'skills' || blockCount(payload, key) > 0 || isCustomSection(key)
  )
  const addable = order.filter((key) => sections[key] && !rows.includes(key))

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
      <button type="button" className="pe-link-button" disabled={disabled} onClick={() => setConfirm(key)}>
        Delete…
      </button>
    )

  const ids = rows.map((key) => `outline:${key}`)

  return (
    <nav className="pe-panel" aria-label="Sections">
      <h2 className="pe-panel-heading">02 on this page</h2>
      <SortList
        ids={ids}
        onMove={(from, to) =>
          editing.setBlockOrder(moveInList(order, order.indexOf(rows[from]), order.indexOf(rows[to])))
        }
      >
        <ol className="pe-section-list">
          {rows.map((key) => {
            const isHidden = hidden.has(key)
            const name = blockTitle(payload, template, key)
            return (
              <Sortable key={key} id={`outline:${key}`} disabled={disabled}>
                {({ setNodeRef, style, handleProps }) => (
                  <li ref={setNodeRef} style={style} className={isHidden ? 'is-hidden' : undefined}>
                    <button
                      type="button"
                      className="pe-outline-grip"
                      aria-label={`Move ${name}`}
                      title="Drag to move"
                      disabled={disabled}
                      {...handleProps}
                    >
                      ⠿
                    </button>
                    <button
                      type="button"
                      className="pe-section-name"
                      onClick={() => !isHidden && onJump(key)}
                      title={isHidden ? 'Hidden from this resume' : `Go to ${name}`}
                    >
                      {name}
                      <span className="pe-count">{isHidden ? 'hidden' : blockCount(payload, key) || ''}</span>
                    </button>
                    <button
                      type="button"
                      className="pe-eye"
                      disabled={disabled}
                      aria-pressed={!isHidden}
                      aria-label={isHidden ? `Show ${name}` : `Hide ${name}`}
                      title={isHidden ? 'Show on this resume' : 'Hide from this resume (nothing is deleted)'}
                      onClick={() => editing.hideBlock(key, !isHidden)}
                    >
                      {isHidden ? 'Show' : 'Hide'}
                    </button>
                  </li>
                )}
              </Sortable>
            )
          })}
        </ol>
      </SortList>

      {adding === null && (
        <button type="button" className="pe-add-section" disabled={disabled} onClick={() => setAdding('menu')}>
          + Add section
        </button>
      )}
      {adding === 'menu' && (
        <div className="pe-add-menu">
          {addable.map((key) => (
            <button key={key} type="button" onClick={() => setAdding(key)}>
              {blockTitle(payload, template, key)}
            </button>
          ))}
          <button type="button" onClick={() => setAdding('custom')}>
            Your own section…
          </button>
          <button type="button" className="pe-link-button" onClick={() => setAdding(null)}>
            Cancel
          </button>
        </div>
      )}
      {adding === 'custom' && (
        <form
          className="pe-add-form"
          onSubmit={async (event) => {
            event.preventDefault()
            const title = customName.trim()
            if (!title) return
            const made = await editing.act({ type: 'add_section', title })
            setCustomName('')
            setAdding(made[0]?.section ?? null)
          }}
        >
          <input
            autoFocus
            aria-label="Section name"
            placeholder="Section name, e.g. Talks"
            value={customName}
            onChange={(event) => setCustomName(event.target.value)}
          />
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
      {adding && adding !== 'menu' && adding !== 'custom' && (
        <div className="pe-add-first">
          <p className="pe-panel-note">First entry in {blockTitle(payload, template, adding)}:</p>
          <AddEntry key={adding} section={adding} editing={editing} startOpen onDone={() => setAdding(null)} />
          <button type="button" className="pe-link-button" onClick={() => setAdding(null)}>
            Not now
          </button>
        </div>
      )}

      {(offPage.length > 0 || offPoints.length > 0) && (
        <details className="pe-off">
          <summary>
            Not on this page <span className="pe-count">{offPage.length + offPoints.length}</span>
          </summary>
          <p className="pe-panel-note">Kept in your master resume. Add them back any time.</p>
          <ul className="pe-off-list">
            {offPage.map(({ section, item }) => (
              <li key={`${section}/${item.id}`}>
                <span className="pe-off-text">
                  <span className="pe-off-kind">{blockTitle(payload, template, section)}</span>
                  {entryName(item)}
                </span>
                <span className="pe-off-actions">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void editing.act({ type: 'restore_item', section, itemId: item.id })}
                  >
                    Add back
                  </button>
                  {deleteButton(`item:${item.id}`, () => {
                    setConfirm(null)
                    void editing.act({ type: 'delete_item', section, itemId: item.id })
                  })}
                </span>
              </li>
            ))}
            {offPoints.map((point) => (
              <li key={point.id}>
                <span className="pe-off-text">
                  <span className="pe-off-kind">Bullet · {itemName(point.section ?? '', point.itemId ?? '')}</span>
                  {plainText(markedContent(point))}
                </span>
                <span className="pe-off-actions">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void editing.act({ type: 'restore_point', pointId: point.id })}
                  >
                    Add back
                  </button>
                  {deleteButton(`point:${point.id}`, () => {
                    setConfirm(null)
                    void editing.act({ type: 'delete_point', pointId: point.id })
                  })}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </nav>
  )
}
