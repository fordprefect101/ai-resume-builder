import { memo } from 'react'
import type { ResumePayload } from '../types/resume'
import { ResumePreview } from '../components/resume/ResumePreview'
import { GALLERY_LOOKS, lookById, type Look } from '../templates/looks'

/** The tile is 116 px wide; the page is drawn at full size and shrunk to fit. */
const SCALE = 116 / 794

type Props = {
  payload: ResumePayload
  /** The look on the page now. */
  current: string
  /** The format's own look (picking it means "follow the format"). */
  formatLook: string
  disabled: boolean
  onPick: (lookId: string) => void
}

/** The person's own resume in one look, shrunk. Read-only and hidden from screen readers. */
const Thumb = memo(function Thumb({ payload, look }: { payload: ResumePayload; look: Look }) {
  const paper = payload.resume.design?.paper
  const shown: ResumePayload = {
    ...payload,
    resume: { ...payload.resume, design: { look: look.id, ...(paper ? { paper } : {}) } },
  }
  return (
    <span className="pe-look-thumb" aria-hidden="true" inert>
      <span style={{ transform: `scale(${SCALE})` }}>
        <ResumePreview payload={shown} thumbnail />
      </span>
    </span>
  )
})

/**
 * The gallery looks, plus the format's own look and the one in use when those are not
 * among them, each drawn with the person's own resume, so they pick by seeing.
 */
export function LookGallery({ payload, current, formatLook, disabled, onPick }: Props) {
  const extra = [formatLook, current]
    .filter((id, index, ids) => ids.indexOf(id) === index && !GALLERY_LOOKS.some((look) => look.id === id))
    .map((id) => lookById(id))
    .filter((look): look is Look => Boolean(look))
  const looks = [...extra, ...GALLERY_LOOKS]
  return (
    <div className="pe-looks">
      <div className="pe-look-grid" role="radiogroup" aria-label="Look">
        {looks.map((look) => (
          <button
            key={look.id}
            type="button"
            role="radio"
            aria-checked={look.id === current}
            className={`pe-look${look.id === current ? ' is-on' : ''}`}
            title={look.description}
            disabled={disabled}
            onClick={() => onPick(look.id)}
          >
            <Thumb payload={payload} look={look} />
            <span className="pe-look-name">
              {look.name}
              {look.id === formatLook && <small> (format’s own)</small>}
            </span>
            {look.atsSafe && <span className="pe-look-badge">ATS-safe</span>}
          </button>
        ))}
      </div>
    </div>
  )
}
