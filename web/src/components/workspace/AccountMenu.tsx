import { useEffect, useRef, useState } from 'react'
import type { AuthUser } from '../../api/authApi'
import { ConnectAiPanel } from '../intelligence/ConnectAiPanel'

type Props = {
  user: AuthUser
  canConnectAi: boolean
  onLogout: () => void
  onStatus: (msg: string) => void
}

function initials(email: string) {
  const name = email.split('@')[0].replace(/[^a-z]/gi, ' ').trim()
  const parts = name.split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? 'y') + (parts[1]?.[0] ?? parts[0]?.[1] ?? 'u')).toLowerCase()
}

/** The account key: who is signed in, "use with your AI" (keys for the MCP), log out. */
export function AccountMenu({ user, canConnectAi, onLogout, onStatus }: Props) {
  const [open, setOpen] = useState(false)
  const [sheet, setSheet] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open && !sheet) return
    const onDown = (event: MouseEvent) => {
      if (open && !ref.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      setSheet(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, sheet])

  return (
    <div className="pe-pop-anchor" ref={ref}>
      <button
        type="button"
        className="pe-key pe-mono"
        aria-label="Your account"
        aria-expanded={open}
        title={user.email}
        onClick={() => setOpen(!open)}
      >
        {initials(user.email)}
      </button>
      {open && (
        <div className="pe-pop pe-account" role="menu">
          <span className="pe-account-who">
            signed in
            <b>{user.email}</b>
          </span>
          {canConnectAi && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                setSheet(true)
              }}
            >
              <svg width="18" height="18" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                <rect x="6" y="6" width="36" height="36" />
                <path d="M14 18l6 6-6 6M24 30h10" />
              </svg>
              use with your ai
              <span className="pe-account-new">new</span>
            </button>
          )}
          <button type="button" role="menuitem" className="pe-account-out" onClick={onLogout}>
            log out
          </button>
        </div>
      )}
      {sheet && (
        <>
          <div className="pe-sheet-back" onClick={() => setSheet(false)} />
          <section className="pe-sheet" role="dialog" aria-label="Use with your AI">
            <header>
              <div>
                <span className="pe-step-label">[ use with your ai ]</span>
                <h2>Connect Claude Code or Cursor.</h2>
                <p>
                  Your AI can read, edit and tailor your resumes and check its own work. Every change shows up
                  here and can be undone.
                </p>
              </div>
              <button type="button" aria-label="Close" onClick={() => setSheet(false)}>
                ×
              </button>
            </header>
            <ConnectAiPanel onStatus={onStatus} />
          </section>
        </>
      )}
    </div>
  )
}
