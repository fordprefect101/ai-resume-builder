import { useEffect, useRef, useState } from 'react'
import { manageResumes } from '../../api/resumeApi'
import { resumeListing, type ResumePayload } from '../../types/resume'

type Props = {
  sessionId: string
  payload: ResumePayload
  /** Only a saved resume can have more than one. */
  enabled: boolean
  onPayload: (payload: unknown, version: number) => void
  onStatus: (msg: string) => void
}

/**
 * The resume name in the top bar, and the list of the person's resumes. All of them
 * share the same entries and facts; each keeps its own choices (api/resumes.py).
 */
export function ResumeSwitcher({ sessionId, payload, enabled, onPayload, onStatus }: Props) {
  const [open, setOpen] = useState(false)
  const [naming, setNaming] = useState<null | 'new' | 'rename'>(null)
  const [name, setName] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const rows = resumeListing(payload)
  const current = rows.find((r) => r.isOpen)!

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
    setNaming(null)
    setConfirmDelete(false)
  }

  async function run(
    action: 'open' | 'new' | 'rename' | 'set_main' | 'delete',
    done: string,
    resumeId?: string,
    newName?: string
  ) {
    setBusy(true)
    try {
      const res = await manageResumes(sessionId, action, resumeId, newName)
      onPayload(res.payload, res.version)
      onStatus(done)
      close()
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Could not change your resumes')
    } finally {
      setBusy(false)
    }
  }

  if (!enabled) {
    return <span className="pe-doc-title">{current.name}</span>
  }

  return (
    <div className="pe-resumes" ref={ref}>
      <button
        type="button"
        className="pe-resumes-button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span className="pe-resumes-name">{current.name}</span>
        {current.isMain && rows.length > 1 && <span className="pe-resumes-badge">Main</span>}
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="pe-menu pe-resumes-menu" role="menu">
          <span className="pe-resumes-head">Your resumes</span>
          {rows.map((r) => (
            <button
              key={r.id}
              type="button"
              role="menuitemradio"
              aria-checked={r.isOpen}
              className={r.isOpen ? 'is-open' : undefined}
              disabled={busy}
              onClick={() => (r.isOpen ? close() : void run('open', `Opened “${r.name}”`, r.id))}
            >
              <span className="pe-resumes-name">{r.name}</span>
              {r.isMain && <span className="pe-resumes-badge">Main</span>}
              {r.forJob && !r.isMain && <span className="pe-resumes-tag">for a job</span>}
            </button>
          ))}
          <span className="pe-menu-sep" role="separator" />
          {naming ? (
            <form
              className="pe-menu-confirm"
              onSubmit={(event) => {
                event.preventDefault()
                if (!name.trim()) return
                if (naming === 'new') void run('new', `Made “${name.trim()}”, a copy of “${current.name}”`, undefined, name)
                else void run('rename', 'Renamed', current.id, name)
              }}
            >
              <label>
                {naming === 'new' ? `Name the copy of “${current.name}”` : 'New name'}
                <input
                  autoFocus
                  value={name}
                  maxLength={80}
                  onChange={(event) => setName(event.target.value)}
                  placeholder={naming === 'new' ? 'e.g. Product roles' : undefined}
                />
              </label>
              <span className="pe-menu-confirm-row">
                <button type="submit" disabled={busy || !name.trim()}>
                  {naming === 'new' ? 'Make it' : 'Rename'}
                </button>
                <button type="button" onClick={() => setNaming(null)}>
                  Cancel
                </button>
              </span>
            </form>
          ) : confirmDelete ? (
            <span className="pe-menu-confirm">
              <span>Delete “{current.name}”? Your entries and points stay; only this resume’s choices go. Undo brings it back.</span>
              <span className="pe-menu-confirm-row">
                <button type="button" className="pe-danger" disabled={busy} onClick={() => void run('delete', `Deleted “${current.name}”`, current.id)}>
                  Delete
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </button>
              </span>
            </span>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                disabled={busy}
                onClick={() => {
                  setName('')
                  setNaming('new')
                }}
              >
                New resume (copy of this one)
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={busy}
                onClick={() => {
                  setName(current.name)
                  setNaming('rename')
                }}
              >
                Rename…
              </button>
              {!current.isMain && (
                <button type="button" role="menuitem" disabled={busy} onClick={() => void run('set_main', `“${current.name}” is now your main resume`, current.id)}>
                  Make this my main resume
                </button>
              )}
              {!current.isMain && (
                <button type="button" role="menuitem" className="pe-danger" disabled={busy} onClick={() => setConfirmDelete(true)}>
                  Delete this resume…
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
