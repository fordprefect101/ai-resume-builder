import { useLayoutEffect, useMemo, useRef } from 'react'
import { improvePoint } from '../api/resumeApi'
import { isResumePayload, type ResumePayload, type SkillGroup } from '../types/resume'
import { moveInList } from './blocks'
import { requestFocus, takeFocusRequest } from './caret'
import type { Edit, Link, PageEditing } from './editing'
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
  /** Contact fields typed since the last save; sent together so none is lost. */
  const basicsDraft = useRef<Record<string, string>>({})
  const queue = useEditQueue({
    sessionId,
    version,
    onSaved: (next, nextVersion) => {
      // Keep the newest saved payload at hand before React re-draws, so a button
      // pressed right after typing finds the new point ids.
      if (isResumePayload(next)) payloadRef.current = next
      basicsDraft.current = {}
      onSaved(next, nextVersion)
    },
  })
  const { enqueue, setDraft, flush } = queue

  const editing: PageEditing = useMemo(() => {
    /** Buttons: save typing first, so ids and positions are current. */
    async function act(edit: Edit) {
      await flush()
      enqueue(edit, true)
      await flush()
      return queue.created.current
    }

    /** The texts a list shows now (an unsaved draft wins). */
    function currentTexts(key: PointsKey): string[] {
      const draft = queue.drafts.get(pointsKeyId(key))
      if (draft) return draft.filter((t) => plainText(t).trim())
      return shownPoints(payloadRef.current, key).map(markedContent)
    }

    function setPoints(key: PointsKey, texts: string[], now = false) {
      const current = payloadRef.current
      const saved = hasPoints(current, key) ? shownPoints(current, key).map(markedContent) : []
      const filled = texts.filter((t) => plainText(t).trim())
      // Only an empty bullet added or dropped: show it, nothing to save.
      if (filled.length === saved.length && filled.every((t, i) => t === saved[i])) {
        setDraft(pointsKeyId(key), texts.length === filled.length ? null : texts)
        return
      }
      enqueue({ type: 'set_points', ...key, texts }, now)
    }

    async function addEntry(section: string, fields: Record<string, string>) {
      const made = await act({ type: 'add_item', section, fields })
      const itemId = made[0]?.itemId
      if (!itemId) return undefined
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

    function reorderItems(section: string, itemIds: string[]) {
      void act({ type: 'reorder_items', section, itemIds })
    }

    return {
      drafts: queue.drafts,
      act,
      setField: (section, itemId, field, value) =>
        enqueue({ type: 'set_field', section, itemId, field, value }),
      setSummary: (text) => enqueue({ type: 'set_summary', text }),
      setSkillGroups: (groups: SkillGroup[], now = false) =>
        enqueue({ type: 'set_skill_groups', groups }, now),
      setBlockTitle: (block, title) => enqueue({ type: 'set_block_title', block, title }),
      setPoints,
      setBasic: (field, value) => {
        basicsDraft.current = { ...basicsDraft.current, [field]: value }
        enqueue({ type: 'set_basics', fields: { ...basicsDraft.current } })
      },
      setLinks: (links: Link[]) => enqueue({ type: 'set_basics', links }, true),
      setList: (section, itemId, field, values) =>
        enqueue({ type: 'set_list', section, itemId, field, values }, true),
      setProjectField: (section, itemId, projectId, field, value) =>
        enqueue({ type: 'set_project_field', section, itemId, projectId, field, value }, field !== 'name'),
      setBlockOrder: (order) => void act({ type: 'set_block_order', order }),
      hideBlock: (block, hidden) => void act({ type: 'set_block_hidden', block, hidden }),
      reorderItems,
      moveItem: (section, itemId, direction) => {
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
        reorderItems(section, order)
      },
      movePoint: (key, from, to) => {
        const texts = currentTexts(key)
        if (from === to || from < 0 || to < 0 || from >= texts.length || to >= texts.length) return
        setPoints(key, moveInList(texts, from, to), true)
      },
      movePointTo: (key, index, target) => {
        const source = currentTexts(key)
        const text = source[index]
        if (text === undefined || pointsKeyId(key) === pointsKeyId(target)) return
        // Both lists in one batch: one save, one undo step.
        enqueue({ type: 'set_points', ...target, texts: [...currentTexts(target), text] })
        enqueue({ type: 'set_points', ...key, texts: source.filter((_, i) => i !== index) }, true)
      },
      addEntry,
      pointId: async (key, index) => {
        await flush()
        return shownPoints(payloadRef.current, key)[index]?.id ?? null
      },
      improvePoint: (key, text) => improvePoint(sessionId, key, text),
    }
  }, [queue.drafts, queue.created, enqueue, setDraft, flush, sessionId])

  return { editing, save: queue, act: editing.act, pointAt: editing.pointId, addEntry: editing.addEntry }
}

export type PageEditor = ReturnType<typeof usePageEditing>
