import { useEffect, useRef, useState } from 'react'
import type { ResumePayload } from '../types/resume'
import { strength, type Check } from './strength'

type Props = {
  payload: ResumePayload
  pages: number
  onFit: () => void
  onContact: () => void
}

/** Light up bullets on the page for a few seconds, and scroll to the first. */
function highlight(editIds: string[]) {
  document.querySelectorAll('.pe-flag').forEach((el) => el.classList.remove('pe-flag'))
  const els = editIds
    .map((id) => document.querySelector<HTMLElement>(`[data-edit-id="${CSS.escape(id)}"]`))
    .filter((el): el is HTMLElement => Boolean(el))
  els.forEach((el) => el.classList.add('pe-flag'))
  els[0]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  window.setTimeout(() => els.forEach((el) => el.classList.remove('pe-flag')), 6000)
}

function Ring({ score }: { score: number }) {
  const r = 20
  const c = 2 * Math.PI * r
  const tone = score >= 85 ? 'good' : score >= 60 ? 'ok' : 'low'
  return (
    <svg className={`pe-ring pe-ring-${tone}`} width="52" height="52" viewBox="0 0 52 52" aria-hidden="true">
      <circle cx="26" cy="26" r={r} className="pe-ring-track" />
      <circle
        cx="26"
        cy="26"
        r={r}
        className="pe-ring-value"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - score / 100)}
        transform="rotate(-90 26 26)"
      />
      <text x="26" y="30" textAnchor="middle">
        {score}
      </text>
    </svg>
  )
}

/**
 * Resume strength in the Edit panel: one number, the next three things worth fixing,
 * and the rest folded away. Rules only, checked as you type; no AI.
 */
export function StrengthCard({ payload, pages, onFit, onContact }: Props) {
  const { score, checks } = strength(payload, pages)
  const todo = checks.filter((c) => !c.ok)
  const next = todo.slice(0, 3)
  const [delta, setDelta] = useState<number | null>(null)
  const last = useRef(score)
  const openedAt = useRef(0)

  useEffect(() => {
    if (!openedAt.current) openedAt.current = Date.now()
    if (score === last.current) return
    const diff = score - last.current
    last.current = score
    // The first moments after opening are the page being measured, not an edit.
    if (Date.now() - openedAt.current < 2500) return
    // Shown for a moment after the score moves, then cleared.
    const show = window.setTimeout(() => setDelta(diff), 0)
    const hide = window.setTimeout(() => setDelta(null), 2500)
    return () => {
      window.clearTimeout(show)
      window.clearTimeout(hide)
    }
  }, [score])

  const act = (check: Check) => {
    if (check.action === 'fit') onFit()
    else if (check.action === 'contact') onContact()
    else if (check.action === 'summary') {
      const el = document.querySelector<HTMLElement>('[data-edit-id="summary"]')
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el?.focus()
    }
  }

  const row = (check: Check) => (
    <li key={check.id} className={check.ok ? 'is-ok' : 'is-todo'}>
      <span className="pe-check-mark" aria-hidden="true">
        {check.ok ? '✓' : '•'}
      </span>
      <span className="pe-check-text">
        <b>{check.title}</b>
        <span>{check.detail}</span>
        {!check.ok && check.editIds && check.editIds.length > 0 && (
          <button type="button" className="pe-link-button" onClick={() => highlight(check.editIds!)}>
            Show me
          </button>
        )}
        {!check.ok && check.action && (
          <button type="button" className="pe-link-button" onClick={() => act(check)}>
            {check.action === 'fit' ? 'Fit to one page' : check.action === 'contact' ? 'Add it' : 'Write it'}
          </button>
        )}
      </span>
    </li>
  )

  return (
    <section className="pe-strength" aria-label="Resume strength">
      <div className="pe-strength-head">
        <Ring score={score} />
        <div>
          <h2>
            Resume strength
            {delta !== null && delta !== 0 && (
              <span className={`pe-delta ${delta > 0 ? 'is-up' : 'is-down'}`}>
                {delta > 0 ? '+' : ''}
                {delta}
              </span>
            )}
          </h2>
          <p>Checked as you type. No AI.</p>
        </div>
      </div>
      {next.length > 0 ? (
        <>
          <h3 className="pe-panel-heading">Next to fix</h3>
          <ul className="pe-checks">{next.map(row)}</ul>
        </>
      ) : (
        <p className="pe-panel-note">Everything checks out.</p>
      )}
      <details className="pe-checks-all">
        <summary>All checks ({checks.length})</summary>
        <ul className="pe-checks">{[...checks.filter((c) => c.ok), ...todo.slice(3)].map(row)}</ul>
      </details>
    </section>
  )
}
