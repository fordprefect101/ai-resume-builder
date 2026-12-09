import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import type { AuthUser } from '../../api/authApi'
import { AI_DATA_NOTICE } from '../AiDataNotice'
import { useTheme } from '../../editor/useTheme'
import '../../styles/landing.css'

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

const STEPS = [
  { n: '1', name: 'import', text: 'A PDF, your voice, or proof: reports, certificates, links.', mark: 'circle' },
  { n: '2', name: 'shape', text: 'Type on the page. Ask AI to tighten a point. 24 looks.', mark: 'triangle' },
  { n: '3', name: 'check', text: 'Numbers, tools and claims must match what you told us.', mark: 'square' },
  { n: '4', name: 'send', text: 'A resume for each job. Fix a date once, fixed everywhere.', mark: 'half' },
] as const

const SPECS = [
  ['formats', '06 · general, us, uk/eu, student, govt, academic'],
  ['looks', '24 · 12 ats-safe'],
  ['resumes per account', 'up to 20, one profile'],
  ['fact check', 'rules, not ai · runs on every point'],
  ['ai improvements', '40 a day, free'],
  ['tools for your ai', '09 · mcp over http'],
  ['history', 'every change, undo and go back'],
  ['export', 'pdf · a4 or letter'],
]

function Mark({ kind, size = 120 }: { kind: (typeof STEPS)[number]['mark']; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth=".6" aria-hidden="true">
      {kind === 'circle' && (
        <>
          <circle cx="24" cy="24" r="20" />
          <circle cx="24" cy="24" r="6" />
          <path d="M24 4v6M24 38v6M4 24h6M38 24h6" />
        </>
      )}
      {kind === 'triangle' && (
        <>
          <path d="M24 5L44 41H4z" />
          <path d="M24 17L34 35H14z" />
        </>
      )}
      {kind === 'square' && (
        <>
          <rect x="5" y="5" width="38" height="38" />
          <path d="M14 25l7 7 14-16" className="ln-signal-stroke" strokeWidth="1.4" />
        </>
      )}
      {kind === 'half' && (
        <>
          <circle cx="24" cy="24" r="20" />
          <path d="M24 4a20 20 0 0 1 0 40z" fill="currentColor" stroke="none" />
        </>
      )}
    </svg>
  )
}

/** The score readout in the demo: rolls up to its value once, like a display. */
function useCountUp(target: number) {
  const [still] = useState(() => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches))
  const [value, setValue] = useState(still ? target : 0)
  useEffect(() => {
    if (still) return
    let raf = 0
    let start: number | null = null
    const step = (t: number) => {
      if (start === null) start = t
      const p = Math.max(0, Math.min(1, (t - start - 300) / 1300))
      setValue(Math.round(target * (1 - Math.pow(1 - p, 3))))
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, still])
  return value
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
  const { theme, toggle } = useTheme()
  const score = useCountUp(86)

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // lets the same file be chosen again
    if (file) onImportPdf(file)
  }

  const upload = () => fileInput.current?.click()
  const ok = status.toLowerCase().includes('saved') || status.toLowerCase().includes('verified')

  return (
    <main className="ln">
      <header className="ln-head">
        <a className="ln-mod ln-word" href="#top">
          resume
          <br />
          builder
          <small>v2 · made in india</small>
        </a>
        <nav className="ln-nav" aria-label="What it does">
          <a className="ln-mod" href="#steps">
            <svg width="46" height="46" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
              <circle cx="24" cy="24" r="19" />
              <circle cx="24" cy="24" r="4" />
            </svg>
            <span>
              profile
              <small>import · voice · proof</small>
            </span>
          </a>
          <a className="ln-mod" href="#steps">
            <svg width="46" height="46" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
              <path d="M24 6L43 40H5z" />
            </svg>
            <span>
              resumes
              <small>tailor · 24 looks · pdf</small>
            </span>
          </a>
          <a className="ln-mod" href="#ai">
            <svg width="46" height="46" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
              <rect x="6" y="6" width="36" height="36" />
              <path d="M14 18l6 6-6 6M24 30h10" />
            </svg>
            <span>
              for your ai
              <small>claude · cursor · mcp</small>
            </span>
          </a>
        </nav>
        <div className="ln-mod ln-account">
          <div className="ln-account-row">
            <button
              type="button"
              className="ln-key ln-mono"
              aria-label={theme === 'dark' ? 'Switch to light' : 'Switch to dark'}
              onClick={toggle}
            >
              {theme === 'dark' ? 'lt' : 'dk'}
            </button>
            {user ? (
              <button type="button" className="ln-key ln-mono" onClick={onLogout} title={user.email}>
                log out
              </button>
            ) : (
              <button type="button" className="ln-key ln-mono" onClick={onOpenAuth}>
                log in
              </button>
            )}
          </div>
          {user ? (
            <span className="ln-mono ln-who" title={user.email}>
              {user.email}
            </span>
          ) : (
            <button type="button" className="ln-key ln-ink ln-mono ln-start" onClick={upload} disabled={importing}>
              start <span aria-hidden="true">→</span>
            </button>
          )}
        </div>
      </header>

      <section id="top" className="ln-hero">
        <div className="ln-mod ln-pitch">
          <span className="ln-num">00</span>
          <div className="ln-pitch-top">
            <span className="ln-mono ln-label">[ resume builder · for every job you apply to ]</span>
            <h1>
              Your work,
              <br />
              written
              <br />
              precisely.
            </h1>
            <p>
              Upload your resume or talk it through. Every point is tightened, tailored to the job, and checked
              against what you actually did.
            </p>
          </div>
          <div className="ln-pitch-actions">
            <div className="ln-cta">
              {hasSaved ? (
                <>
                  <button type="button" className="ln-key ln-ink ln-big" onClick={onOpenSaved}>
                    open your resume <span className="ln-mono">→</span>
                  </button>
                  <button type="button" className="ln-key ln-big" onClick={onVoiceStart}>
                    <span className="ln-dot" aria-hidden="true" />
                    keep building by voice
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="ln-key ln-ink ln-big" disabled={importing} onClick={upload}>
                    {importing ? 'reading your resume…' : 'upload your resume'} <span className="ln-mono">↑</span>
                  </button>
                  <button type="button" className="ln-key ln-big" onClick={onVoiceStart}>
                    <span className="ln-dot" aria-hidden="true" />
                    talk it through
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
            <div className="ln-mono ln-facts">
              <span>■ free to start</span>
              <span>■ nothing invented</span>
              <span>■ undo anything</span>
            </div>
            {status && <p className={ok ? 'ln-status is-ok' : 'ln-status'}>{status}</p>}
            <p className="ln-fine">
              {user ? '' : 'Guest work stays in this visit. Save it to an account to keep it. '}
              {AI_DATA_NOTICE}
            </p>
          </div>
        </div>

        <div className="ln-mod ln-demo" aria-label="Example: a resume being improved and checked">
          <span className="ln-mono ln-demo-tag">01 · live document</span>
          <span className="ln-mono ln-demo-tag ln-demo-tag-right">
            <span className="ln-led" aria-hidden="true" />
            checking
          </span>
          <article className="ln-paper">
            <div className="ln-paper-name">Ananya Kulkarni</div>
            <div className="ln-mono ln-paper-meta">ananya.k@example.com · bengaluru · linkedin</div>
            <hr />
            <div className="ln-mono ln-paper-sec">01 EXPERIENCE</div>
            <div className="ln-paper-row">
              <b>Product Marketing Manager</b>
              <span className="ln-mono">2022 — now</span>
            </div>
            <div className="ln-paper-org">Lumen Health</div>
            <ul>
              <li>
                <span className="ln-strike">Responsible for handling onboarding emails for new users.</span>
                <span className="ln-new">
                  Rewrote onboarding emails and in-app tips, lifting week-one activation from{' '}
                  <b className="ln-mark">31% to 44%</b>.
                </span>
              </li>
              <li>Led the launch of a teleconsultation plan that reached 48,000 paying members in its first year.</li>
              <li>Ran 22 pricing and messaging tests with the growth team and kept a shared log of results.</li>
            </ul>
            <div className="ln-paper-row">
              <b>Senior Marketing Associate</b>
              <span className="ln-mono">2019 — 2022</span>
            </div>
            <div className="ln-paper-org">Kite Commerce</div>
            <div className="ln-paper-bar" style={{ width: '90%' }} />
            <div className="ln-paper-bar" style={{ width: '74%' }} />
          </article>
          <div className="ln-mod ln-meter-card">
            <div className="ln-meter-head">
              <span className="ln-mono">02 strength</span>
              <span className="ln-mono ln-digits">{String(score).padStart(3, '0')}</span>
            </div>
            <div className="ln-meter" aria-hidden="true">
              {Array.from({ length: 10 }, (_, i) => (
                <span key={i} className={i < 8 ? 'is-on' : i === 8 ? 'is-hot' : undefined} style={{ animationDelay: `${(0.3 + i * 0.13).toFixed(2)}s` }} />
              ))}
            </div>
            <span className="ln-mono ln-meter-note">2 to fix · runs to 1 page</span>
          </div>
          <div className="ln-mod ln-check-chip ln-new">
            <svg width="22" height="22" viewBox="0 0 48 48" fill="none" strokeWidth="3" aria-hidden="true" className="ln-signal-stroke">
              <rect x="6" y="6" width="36" height="36" />
              <path d="M15 25l6 6 12-14" />
            </svg>
            <span className="ln-mono">
              31% → 44%
              <br />
              <span>matches your facts</span>
            </span>
          </div>
        </div>
      </section>

      <section id="steps" className="ln-steps">
        {STEPS.map((step, i) => (
          <div key={step.n} className="ln-mod ln-tile" style={{ animationDelay: `${(0.1 + i * 0.08).toFixed(2)}s` }}>
            <span className="ln-num ln-num-big">{step.n}</span>
            <span className="ln-tile-mark">
              <Mark kind={step.mark} />
            </span>
            <span className="ln-tile-text">
              <b>{step.name}</b>
              <span>{step.text}</span>
            </span>
          </div>
        ))}
      </section>

      <section id="ai" className="ln-two">
        <div className="ln-mod ln-ai">
          <span className="ln-num">05</span>
          <span className="ln-mono ln-label">[ for your ai ]</span>
          <h2>
            Tell Claude.
            <br />
            It edits the real thing.
          </h2>
          <p>
            One command connects Claude Code or Cursor. It reads your profile, makes a resume for the job, and runs the
            same fact check before it says it is done. Every change lands here and can be undone.
          </p>
        </div>
        <div className="ln-screen-frame">
          <div className="ln-screen ln-mono">
            <span className="ln-dim">$ claude mcp add --transport http resume-builder …/api/mcp</span>
            <span className="ln-dim">connected · 9 tools</span>
            <span className="ln-gap">
              <span className="ln-signal">›</span>{' '}
              <span className="ln-type" style={{ ['--n' as string]: 46 }}>
                make a resume for the acme pm job, tighten it
              </span>
            </span>
            <span className="ln-later" style={{ animationDelay: '1.4s' }}>
              {'  '}create_resume acme · product marketing lead
            </span>
            <span className="ln-later" style={{ animationDelay: '1.8s' }}>
              {'  '}edit_resume 3 points reworded, main untouched
            </span>
            <span className="ln-later" style={{ animationDelay: '2.2s' }}>
              {'  '}check_resume <span className="ln-signal">■</span> 0 problems · nothing invented
            </span>
            <span className="ln-end">
              <span className="ln-signal">›</span> <span className="ln-cur">█</span>
            </span>
          </div>
        </div>
      </section>

      <section className="ln-mod ln-spec">
        <span className="ln-num">06</span>
        <span className="ln-mono ln-label">[ spec sheet ]</span>
        <dl className="ln-mono">
          {SPECS.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <footer className="ln-foot ln-mono">
        <span>resume builder · made by parth rana</span>
        <span>
          <a href="#ai">for your ai</a>
          <a href="#steps">how it works</a>
        </span>
      </footer>
      {authModal}
    </main>
  )
}
