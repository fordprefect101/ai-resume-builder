import { useLayoutEffect, useMemo, useRef } from 'react'
import { isResumePayload, type ResumePayload } from '../types/resume'
import { requestFocus, takeFocusRequest } from './caret'
import type { PageEditing } from './editing'
import { plainText } from './marks'
import {
  hasPoints,
  markedContent,
  POINT_SECTIONS,
  pointsKeyId,
  shownPoints,
  type PointsKey,
} from './points'
import { useEditQueue } from './useEditQueue'

type Options = {
  payload: ResumePayload
  sessionId: string
  version: number | null
  onSaved: (payload: unknown, version: number) => void
}

/**
 * Everything the page editor changes goes through here: typing (saved after a
 * pause) and buttons (saved at once). One place, so nothing saves around the queue.
 */
export function usePageEditing({ payload, sessionId, version, onSaved }: Options) {
  const payloadRef = useRef(payload)
  useLayoutEffect(() => {
    payloadRef.current = payload
  }, [payload])
  const queue = useEditQueue({
    sessionId,
    version,
    onSaved: (next, nextVersion) => {
      // Keep the newest saved payload at hand before React re-draws, so a button
      // pressed right after typing finds the new point ids.
      if (isResumePayload(next)) payloadRef.current = next
      onSaved(next, nextVersion)
    },
  })
  const { enqueue, setDraft, flush } = queue

  const editing: PageEditing = useMemo(
    () => ({
      drafts: queue.drafts,
      setField: (section, itemId, field, value) =>
        enqueue({ type: 'set_field', section, itemId, field, value }),
      setSummary: (text) => enqueue({ type: 'set_summary', text }),
      setSkills: (skills) => enqueue({ type: 'set_skills', skills }),
      setSectionTitle: (section, title) => enqueue({ type: 'set_section_title', section, title }),
      setPoints: (key: PointsKey, texts: string[], now = false) => {
        const current = payloadRef.current
        const saved = hasPoints(current, key) ? shownPoints(current, key).map(markedContent) : []
        const filled = texts.filter((t) => plainText(t).trim())
        // Only an empty bullet added or dropped: show it, nothing to save.
        if (filled.length === saved.length && filled.every((t, i) => t === saved[i])) {
          setDraft(pointsKeyId(key), texts.length === filled.length ? null : texts)
          return
        }
        enqueue({ type: 'set_points', ...key, texts }, now)
      },
    }),
    [queue.drafts, enqueue, setDraft]
  )

  /** Buttons: save typing first, so ids and positions are current. */
  async function act(edit: Record<string, unknown> & { type: string }) {
    await flush()
    enqueue(edit, true)
    await flush()
    return queue.created.current
  }

  /**
   * A new entry at the end of a section (it goes on this resume too). Entries with
   * bullets open their first bullet with the caret in it.
   */
  async function addEntry(section: string, fields: Record<string, string>) {
    const made = await act({ type: 'add_item', section, fields })
    const itemId = made[0]?.itemId
    if (!itemId) return
    const firstBullet = `${pointsKeyId({ section, itemId, projectId: null })}#0`
    if (POINT_SECTIONS.has(section)) {
      requestFocus(firstBullet, 'start')
      setDraft(pointsKeyId({ section, itemId, projectId: null }), [''])
    }
    requestAnimationFrame(() => {
      const entry = document.querySelector<HTMLElement>(`[data-pe-item="${CSS.escape(itemId)}"]`)
      entry?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      const el = document.querySelector<HTMLElement>(`[data-edit-id="${CSS.escape(firstBullet)}"]`)
      if (el) takeFocusRequest(firstBullet, el)
    })
    return itemId
  }

  /** The point id at a position in a list, after pending typing is saved. */
  async function pointAt(key: PointsKey, index: number): Promise<string | null> {
    await flush()
    return shownPoints(payloadRef.current, key)[index]?.id ?? null
  }

  function moveItem(section: string, itemId: string, direction: -1 | 1) {
    const current = payloadRef.current
    const all = (current.inventory.sections[section]?.items ?? []).map((i) => i.id)
    const shown = new Set(current.resume.includedIds[section] ?? [])
    const visible = all.filter((id) => shown.has(id))
    const at = visible.indexOf(itemId)
    const other = visible[at + direction]
    if (at < 0 || !other) return
    const order = [...all]
    const a = order.indexOf(itemId)
    const b = order.indexOf(other)
    ;[order[a], order[b]] = [order[b], order[a]]
    void act({ type: 'reorder_items', section, itemIds: order })
  }

  function moveSection(section: string, direction: -1 | 1) {
    const order = [...payloadRef.current.resume.sectionOrder]
    const at = order.indexOf(section)
    const to = at + direction
    if (at < 0 || to < 0 || to >= order.length) return
    ;[order[at], order[to]] = [order[to], order[at]]
    void act({ type: 'reorder_sections', order })
  }

  return {
    editing,
    save: queue,
    act,
    pointAt,
    moveItem,
    moveSection,
    addEntry,
  }
}

export type PageEditor = ReturnType<typeof usePageEditing>
