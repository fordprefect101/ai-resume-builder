import { useState } from 'react'
import type { ResumePayload } from '../../types/resume'
import { analyzeJobDescription, getClaimProvenance } from '../../api/resumeApi'

type Props = {
  sessionId: string
  payload: ResumePayload
  contentLocked: boolean
  onPayload: (payload: unknown, version: number) => void
  onStatus: (msg: string) => void
}

/**
 * The Tailor tab: a resume for one job (a new resume, opened; Main stays as it is),
 * and where each line came from. Changing things in plain words lives in the ⌘K bar;
 * history sits next to Undo.
 */
export function IntelligencePanel({ sessionId, payload, contentLocked, onPayload, onStatus }: Props) {
  const [jdText, setJdText] = useState('')
  const [busy, setBusy] = useState(false)
  const [provenance, setProvenance] = useState<{ claim: string; facts: string[] } | null>(null)

  async function handleJdAnalyze() {
    if (!jdText.trim() || contentLocked) return
    setBusy(true)
    try {
      const res = await analyzeJobDescription(sessionId, jdText)
      onPayload(res.payload, res.version)
      setJdText('')
      onStatus('Made a resume for that job and opened it. Your main resume is unchanged.')
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Could not tailor to that job')
    } finally {
      setBusy(false)
    }
  }

  async function showProvenance(claimId: string) {
    try {
      const res = await getClaimProvenance(sessionId, claimId)
      const claim = res.claim as { content?: string }
      const facts = (res.facts as Array<{ content?: string }>).map((f) => f.content || '')
      setProvenance({ claim: claim.content || '', facts: facts.filter(Boolean) })
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Could not show where this line came from')
    }
  }

  const lines = (payload.claims ?? []).filter((c) => c.content)

  return (
    <>
      <section className="pe-module tailor-job">
        <span className="pe-step-label">01 job</span>
        <h2>A resume for one job.</h2>
        <p className="pe-panel-note">Paste the job. You get a new resume aimed at it, and your main one stays as it is.</p>
        <label className="pe-recessed-label">
          job description
          <textarea
            value={jdText}
            disabled={contentLocked || busy}
            placeholder="Paste the job description…"
            rows={8}
            onChange={(e) => setJdText(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="pe-key-ink pe-key-wide"
          disabled={contentLocked || busy || !jdText.trim()}
          onClick={() => void handleJdAnalyze()}
        >
          {busy ? 'making it…' : 'make the resume'} <span aria-hidden="true">→</span>
        </button>
      </section>

      {lines.length > 0 && (
        <details className="pe-module tailor-why">
          <summary>
            <span className="pe-step-label">02 why is this line here?</span>
          </summary>
          <p className="pe-panel-note">Pick a line to see the facts about you it is based on.</p>
          <ul className="claim-list">
            {lines.map((c) => (
              <li key={c.id}>
                <p>{c.content}</p>
                <button type="button" onClick={() => void showProvenance(c.id)}>
                  show the facts
                </button>
              </li>
            ))}
          </ul>
          {provenance && (
            <div className="provenance-box">
              <strong>Line</strong>
              <p>{provenance.claim}</p>
              <strong>Based on</strong>
              {provenance.facts.length === 0 ? (
                <p className="muted">No saved facts for this line yet.</p>
              ) : (
                <ul>
                  {provenance.facts.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </details>
      )}
    </>
  )
}
