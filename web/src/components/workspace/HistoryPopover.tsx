import { useEffect, useRef, useState } from 'react'
import { ClockCounterClockwise } from '@phosphor-icons/react'
import { getVersionHistory, restoreVersion, type VersionEntry } from '../../api/resumeApi'

type Props = {
  sessionId: string
  disabled: boolean
  onPayload: (payload: unknown, version: number) => void
  onStatus: (msg: string) => void
}

function when(iso: string | null) {
  if (!iso) return 'earlier'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'earlier'
  const mins = Math.round((Date.now() - d.getTime()) / 60000)
  if (mins < 1) return 'now'
  if (mins < 60) return `${mins} min`
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h`
  return d.toLocaleDateString()
}

/** Every saved change, next to Undo: go back to any point. */
export function HistoryPopover({ sessionId, disabled, onPayload, onStatus }: Props) {
  const [open, setOpen] = useState(false)
  const [versions, setVersions] = useState<VersionEntry[] | null>(null)
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    let live = true
    getVersionHistory(sessionId)
      .then((res) => live && setVersions(res.versions))
      .catch(() => live && setVersions([]))
    const onDown = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      live = false
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, sessionId])

  async function restore(version: number) {
    setBusy(true)
    try {
      const res = await restoreVersion(sessionId, version)
      onPayload(res.payload, res.version)
      onStatus(`Went back to ${version === 0 ? 'the start' : `step ${version}`}. Undo returns.`)
      setOpen(false)
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Could not go back')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pe-pop-anchor" ref={ref}>
      <button
        type="button"
        className="pe-key pe-icon"
        aria-label="History"
        title="Every change, go back to any point"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          if (!open) setVersions(null)
          setOpen(!open)
        }}
      >
        <ClockCounterClockwise size={17} weight="bold" />
      </button>
      {open && (
        <div className="pe-pop pe-history" role="dialog" aria-label="History">
          <span className="pe-pop-label">History</span>
          {versions === null && <p className="pe-pop-empty">Loading…</p>}
          {versions?.length === 0 && <p className="pe-pop-empty">No changes yet.</p>}
          <ol>
            {(versions ?? []).slice(0, 30).map((v) => (
              <li key={v.version}>
                <span className="pe-mono">{String(v.version).padStart(2, '0')}</span>
                <span className="pe-history-what">
                  {v.summary || 'Change saved'}
                  <small>{when(v.createdAt)}</small>
                </span>
                <button type="button" className="pe-mono" disabled={busy} onClick={() => void restore(v.version)}>
                  Go back
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}
