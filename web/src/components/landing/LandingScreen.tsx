import { useRef, type ChangeEvent, type ReactNode } from 'react'
import type { AuthUser } from '../../api/authApi'
import { AI_DATA_NOTICE } from '../AiDataNotice'
import { VoiceOrb } from '../voice'

type Props = {
  user: AuthUser | null
  status: string
  onLogout: () => void
  onOpenAuth: () => void
  onOpenSaved: () => void
  onVoiceStart: () => void
  onImportPdf: (file: File) => void
  importing: boolean
  authModal: ReactNode
}

export function LandingScreen({
  user,
  status,
  onLogout,
  onOpenAuth,
  onOpenSaved,
  onVoiceStart,
  onImportPdf,
  importing,
  authModal,
}: Props) {
  const hasSaved = Boolean(user?.resumeSessionId)
  const fileInput = useRef<HTMLInputElement>(null)

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // lets the same file be chosen again
    if (file) onImportPdf(file)
  }

  return (
    <main className="intake-landing">
      <header className="landing-topbar">
        <div className="brand-mark">Resume companion</div>
        <div className="landing-account">
          {user ? (
            <>
              <span className="account-chip">{user.email}</span>
              <button className="ghost-action" type="button" onClick={onLogout}>
                Log out
              </button>
            </>
          ) : (
            <button type="button" onClick={onOpenAuth}>
              Log in
            </button>
          )}
        </div>
      </header>

      <div className="landing-shell">
        <section className="intake-card">
          <div className="landing-hero">
            <p className="eyebrow">For your next chapter</p>
            <h1>Let’s build your resume.</h1>
            <p className="intro">
              Tell me about yourself. I’ll help turn what you know into
              something you can show.
            </p>
            <div className="landing-orb">
              <VoiceOrb mood="idle" size="sm" />
            </div>
          </div>

          <div className="intake-actions with-saved">
            {hasSaved ? (
              <>
                <button
                  className="intake-option primary"
                  type="button"
                  onClick={onOpenSaved}
                >
                  <strong>Open your resume</strong>
                  <span>Continue the one saved to this account</span>
                </button>
                <button
                  className="intake-option"
                  type="button"
                  onClick={onVoiceStart}
                >
                  <strong>Start with your voice</strong>
                  <span>Opens your saved resume to keep building</span>
                </button>
              </>
            ) : (
              <>
                <button
                  className="intake-option primary"
                  type="button"
                  onClick={onVoiceStart}
                >
                  <strong>Start with your voice</strong>
                  <span>Answer one question at a time</span>
                </button>
                <button
                  className="intake-option"
                  type="button"
                  disabled={importing}
                  onClick={() => fileInput.current?.click()}
                >
                  <strong>{importing ? 'Reading your resume…' : 'Upload your resume'}</strong>
                  <span>Start from a PDF you already have</span>
                </button>
                <input
                  ref={fileInput}
                  type="file"
                  accept="application/pdf,.pdf"
                  aria-label="Upload your resume as a PDF"
                  hidden
                  onChange={handleFile}
                />
              </>
            )}
          </div>

          <p className="landing-hint">
            Guest work stays in this visit. Save when you want to keep it.
          </p>
          <p className="landing-hint">{AI_DATA_NOTICE}</p>
          {status && (
            <p
              className={
                status.toLowerCase().includes('saved') ||
                status.toLowerCase().includes('verified')
                  ? 'landing-status ok'
                  : 'landing-status'
              }
            >
              {status}
            </p>
          )}
        </section>
      </div>
      {authModal}
    </main>
  )
}
