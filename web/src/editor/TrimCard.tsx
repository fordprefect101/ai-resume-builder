import { AnimatePresence, motion } from 'motion/react'
import type { ResumePayload } from '../types/resume'
import { TRIM_REASON, trimSuggestions } from './trimSuggest'

type Props = {
  payload: ResumePayload
  onRemove: (pointId: string) => void
}

const plain = (text: string) => text.replace(/[*_+`]/g, '').trim()

/**
 * Shown when the page is still two pages at the smallest readable size: the bullets
 * that matter least, each one click from coming off. Removing keeps the bullet in the
 * master resume, so it can come back.
 */
export function TrimCard({ payload, onRemove }: Props) {
  const picks = trimSuggestions(payload)
  if (!picks.length) return null
  const forJob = Boolean(payload.resume.targetJob)
  return (
    <aside className="pe-trim" aria-label="Fit on one page">
      <p className="pe-trim-head">
        <strong>Two pages, even at the smallest readable size.</strong>{' '}
        {forJob ? 'These points matter least for this job.' : 'These points matter least.'} Take some off and this
        note goes away once it fits on one page.
      </p>
      <ul>
        <AnimatePresence initial={false}>
          {picks.map(({ point, reason }) => (
            <motion.li
              key={point.id}
              layout
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
            >
              <span className="pe-trim-text">{plain(point.content)}</span>
              <span className="pe-trim-why">{TRIM_REASON[reason]}</span>
              <button type="button" className="pe-link-button" onClick={() => onRemove(point.id)}>
                Remove from this resume
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <small className="pe-panel-note">Removed points stay in your master resume. Undo works too.</small>
    </aside>
  )
}
