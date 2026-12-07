import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getResume,
  sendPageEdits,
  VersionConflictError,
  type PageEdit,
} from '../api/resumeApi'

export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error'

type Options = {
  sessionId: string
  version: number | null
  onSaved: (payload: unknown, version: number) => void
}

const DEBOUNCE_MS = 700
const MAX_BATCH = 50

/** Typing edits to the same place replace each other while they wait. */
function coalesceKey(edit: PageEdit, fallback: number): string {
  switch (edit.type) {
    case 'set_points':
      return `points:${edit.section}/${edit.itemId}/${edit.projectId ?? ''}`
    case 'set_field':
      return `field:${edit.section}/${edit.itemId}/${edit.field}`
    case 'set_summary':
      return 'summary'
    case 'set_skills':
    case 'set_skill_groups':
      return 'skills'
    case 'set_section_title':
      return `title:${edit.section}`
    case 'set_block_title':
      return `title:${edit.block}`
    case 'set_basics':
      return edit.links ? 'basics:links' : 'basics:fields'
    case 'set_project_field':
      return `project:${edit.itemId}/${edit.projectId}/${edit.field}`
    default:
      return `once:${fallback}`
  }
}

/**
 * Saves page edits in small batches: typing waits 700 ms after the last key,
 * buttons save at once. Each batch is one undo step. If the resume changed
 * elsewhere (another tab), the latest version is loaded and the person is told.
 *
 * `drafts` holds the point lists typed but not yet saved, so the page shows them
 * straight away (and a new bullet can take the caret before the server answers).
 */
export function useEditQueue({ sessionId, version, onSaved }: Options) {
  const pending = useRef(new Map<string, PageEdit>())
  const counter = useRef(0)
  const timer = useRef<number | undefined>(undefined)
  const inflight = useRef<Promise<void> | null>(null)
  const versionRef = useRef(version)
  const onSavedRef = useRef(onSaved)
  /** Entries made by the last saved batch (add_item), so the caret can go to them. */
  const created = useRef<Array<{ section: string; itemId: string }>>([])
  const [drafts, setDrafts] = useState(() => new Map<string, string[]>())
  const [state, setState] = useState<SaveState>('idle')
  const [message, setMessage] = useState('')

  useEffect(() => {
    onSavedRef.current = onSaved
  }, [onSaved])

  useEffect(() => {
    if (!inflight.current) versionRef.current = version
  }, [version])

  const dropSavedDrafts = useCallback(() => {
    setDrafts((current) => {
      const next = new Map<string, string[]>()
      for (const [id, texts] of current) {
        // Keep lists still being typed, and ones with an empty bullet (the server
        // drops empty bullets, but the caret may be in one).
        if (pending.current.has(`points:${id}`) || texts.some((t) => !t)) next.set(id, texts)
      }
      return next
    })
  }, [])

  const flush = useCallback(async (): Promise<void> => {
    window.clearTimeout(timer.current)
    for (;;) {
      if (inflight.current) {
        await inflight.current
        continue
      }
      if (pending.current.size === 0 || versionRef.current === null) return

      const batch = [...pending.current.values()].slice(0, MAX_BATCH)
      const sentKeys = [...pending.current.keys()].slice(0, MAX_BATCH)
      sentKeys.forEach((key) => pending.current.delete(key))
      setState('saving')
      created.current = []

      inflight.current = (async () => {
        try {
          const res = await sendPageEdits(sessionId, versionRef.current ?? 0, batch)
          versionRef.current = res.version
          created.current = res.created ?? []
          onSavedRef.current(res.payload, res.version)
          setMessage('')
          setState(pending.current.size ? 'pending' : 'saved')
        } catch (err) {
          pending.current.clear()
          const conflict = err instanceof VersionConflictError
          setMessage(
            conflict
              ? 'This resume was changed in another tab or window. The latest version is shown; your last change was not saved.'
              : `${err instanceof Error ? err.message : 'Save failed'}. The last saved version is shown.`
          )
          setState('error')
          try {
            const fresh = await getResume(sessionId)
            versionRef.current = fresh.version
            onSavedRef.current(fresh.payload, fresh.version)
          } catch {
            /* keep what is on screen; the message already says the save failed */
          }
        } finally {
          dropSavedDrafts()
          inflight.current = null
        }
      })()
    }
  }, [sessionId, dropSavedDrafts])

  /** Queue an edit. `now` saves at once (buttons); otherwise after a short pause. */
  const enqueue = useCallback(
    (edit: PageEdit, now = false) => {
      counter.current += 1
      const key = coalesceKey(edit, counter.current)
      pending.current.delete(key)
      pending.current.set(key, edit)
      if (edit.type === 'set_points') {
        const id = `${edit.section}/${edit.itemId}/${edit.projectId ?? ''}`
        setDrafts((current) => new Map(current).set(id, edit.texts as string[]))
      }
      setState('pending')
      window.clearTimeout(timer.current)
      if (now) void flush()
      else timer.current = window.setTimeout(() => void flush(), DEBOUNCE_MS)
    },
    [flush]
  )

  /** Show a point list without saving it (null: show the saved list again). */
  const setDraft = useCallback((id: string, texts: string[] | null) => {
    setDrafts((current) => {
      const next = new Map(current)
      if (texts) next.set(id, texts)
      else next.delete(id)
      return next
    })
  }, [])

  // Save what is waiting before the tab closes or reloads.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (pending.current.size || inflight.current) {
        void flush()
        event.preventDefault()
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [flush])

  return { enqueue, flush, drafts, setDraft, state, message, created }
}

export type EditQueue = ReturnType<typeof useEditQueue>
