import { useEffect, useState, type RefObject } from 'react'
import { CheckCircle, WarningCircle } from '@phosphor-icons/react'
import type { ResumePayload, SkillGroup } from '../types/resume'
import { atsChecks, keywordReport, type AtsCheck, type KeywordReport } from './atsCheck'

type Props = {
  payload: ResumePayload
  pageRef: RefObject<HTMLElement | null>
  /** Changes whenever the page may have changed. */
  version: string
  onAddSkill?: (groups: SkillGroup[]) => void
}

function withSkill(payload: ResumePayload, skill: string): SkillGroup[] {
  const groups = payload.inventory.skillGroups?.length
    ? payload.inventory.skillGroups
    : [{ id: 'sg_plain', name: '', skills: payload.inventory.skills }]
  return groups.map((g, i) => (i === 0 ? { ...g, skills: [...g.skills, skill] } : g))
}

/** "Can hiring software read it?": plain checks on the page text, plus job keywords. */
export function AtsPanel({ payload, pageRef, version, onAddSkill }: Props) {
  const [checks, setChecks] = useState<AtsCheck[]>([])
  const [keywords, setKeywords] = useState<KeywordReport | null>(null)

  useEffect(() => {
    // Read the page after it has drawn (and auto spacing has settled).
    const timer = window.setTimeout(() => {
      const paper = pageRef.current?.querySelector<HTMLElement>('.resume-paper')
      if (!paper) return
      setChecks(atsChecks(paper, payload))
      setKeywords(keywordReport(paper, payload))
    }, 400)
    return () => window.clearTimeout(timer)
  }, [payload, pageRef, version])

  if (!checks.length) return null
  const passed = checks.filter((c) => c.ok).length

  return (
    <section className="pe-module pe-ats" aria-label="Can hiring software read it?">
      <span className="pe-step-label">Check</span>
      <h2>Can hiring software read it?</h2>
      <p className="pe-panel-note">
        {passed} of {checks.length} checks pass. Online job forms feed your PDF to software that reads only its text.
      </p>
      <ul className="pe-ats-list">
        {checks.map((check) => (
          <li key={check.id} className={check.ok ? 'is-ok' : 'is-warn'}>
            {check.ok ? <CheckCircle size={16} weight="fill" /> : <WarningCircle size={16} weight="fill" />}
            <span>
              <strong>{check.title}</strong>
              {!check.ok && <small>{check.detail}</small>}
            </span>
          </li>
        ))}
      </ul>

      {keywords && (
        <div className="pe-ats-keywords">
          <h3>Job keywords</h3>
          {keywords.used.length > 0 && (
            <p>
              <small>On your page</small>
              <span className="pe-ats-chips">{keywords.used.map((k) => <span key={k} className="is-ok">{k}</span>)}</span>
            </p>
          )}
          {keywords.missing.length > 0 && (
            <p>
              <small>You have these, but they are not on the page</small>
              <span className="pe-ats-chips">
                {keywords.missing.map((k) =>
                  onAddSkill ? (
                    <button key={k} type="button" onClick={() => onAddSkill(withSkill(payload, k))} title="Add to your skills">
                      + {k}
                    </button>
                  ) : (
                    <span key={k}>{k}</span>
                  )
                )}
              </span>
            </p>
          )}
          {keywords.gaps.length > 0 && (
            <p>
              <small>Real gaps: not in anything you told us, so they stay off</small>
              <span className="pe-ats-chips">{keywords.gaps.map((k) => <span key={k} className="is-gap">{k}</span>)}</span>
            </p>
          )}
        </div>
      )}
      <small className="pe-panel-note">Reads the page that becomes your PDF. Close to what the software sees, not identical.</small>
    </section>
  )
}
