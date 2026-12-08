import { useState, type RefObject } from 'react'
import type { ResumePayload } from '../types/resume'
import { TEMPLATES, templateById } from '../templates/templates'
import { lookOf, type Knobs } from '../templates/looks'
import {
  ACCENTS,
  contrastOnWhite,
  DEFAULT_MARGIN,
  FONTS,
  measurePages,
  pageKnobs,
  paperStyle,
  RANGES,
  type Design,
} from './design'
import { LookGallery } from './LookGallery'

type Props = {
  payload: ResumePayload
  design: Design
  pages: number
  disabled: boolean
  pageRef: RefObject<HTMLElement | null>
  /** While a slider moves: show it on the page, save nothing yet. */
  onPreview: (design: Design | null) => void
  /** Save. `replace` drops every setting not given (Reset). */
  onSave: (design: Design, replace?: boolean) => Promise<void>
  onTemplateChange: (templateId: string) => void
}

type NumKey = 'fontSize' | 'lineHeight' | 'sectionGap' | 'margin'

/** What a slider shows when the person has not moved it: the look's own value. */
function lookDefaults(knobs: Knobs): Record<NumKey, number> {
  return {
    fontSize: knobs.fontSize,
    lineHeight: knobs.lineHeight,
    sectionGap: knobs.sectionGap,
    margin: DEFAULT_MARGIN,
  }
}

function shown(key: NumKey, value: number): string {
  if (key === 'margin') return `${(value / 96).toFixed(2)} in`
  if (key === 'fontSize') return `${value} pt`
  if (key === 'sectionGap') return `${value} px`
  return value.toFixed(2)
}

/** Put a design on the paper element directly (used while fitting, before saving). */
function applyToPaper(paper: HTMLElement, payload: ResumePayload, design: Design) {
  const { style, data } = paperStyle(design, pageKnobs(payload, design))
  for (const prop of ['font-size', 'line-height', '--rs-font', '--rs-gap', '--rs-accent', '--rs-link']) {
    paper.style.removeProperty(prop)
  }
  paper.removeAttribute('data-accent')
  for (const [key, value] of Object.entries(style)) {
    if (key.startsWith('--')) paper.style.setProperty(key, String(value))
    else paper.style.setProperty(key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), String(value))
  }
  for (const [key, value] of Object.entries(data)) paper.setAttribute(key, value)
}

/**
 * Design tab. The first things people change are up top (template, font, size,
 * spacing, colour, one page); the rest is folded under "More settings".
 */
export function DesignPanel({ payload, design, pages, disabled, pageRef, onPreview, onSave, onTemplateChange }: Props) {
  const [fitMessage, setFitMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const template = templateById(payload.templateId)
  const auto = payload.templateChoice === 'auto'
  const look = lookOf(payload, design.look ?? null)
  const knobs = pageKnobs(payload, design)
  const DEFAULT_SHOWN = lookDefaults(knobs)

  /** Picking a look starts it fresh: the person's own changes go, the paper size stays. */
  function pickLook(id: string) {
    setFitMessage(null)
    const keep: Design = design.paper ? { paper: design.paper } : {}
    void onSave(id === template.look ? keep : { ...keep, look: id }, true)
  }

  const slider = (key: NumKey, label: string) => {
    const range = RANGES[key]
    const value = design[key] ?? DEFAULT_SHOWN[key]
    return (
      <label className="pe-range">
        <span>{label}</span>
        <input
          type="range"
          min={range.min}
          max={range.max}
          step={range.step}
          value={value}
          disabled={disabled}
          aria-valuetext={shown(key, value)}
          onChange={(event) => onPreview({ ...design, [key]: Number(event.target.value) })}
          onPointerUp={(event) => void onSave({ [key]: Number((event.target as HTMLInputElement).value) })}
          onKeyUp={(event) => void onSave({ [key]: Number((event.target as HTMLInputElement).value) })}
        />
        <span className="pe-range-value">{shown(key, value)}</span>
      </label>
    )
  }

  async function fitToOnePage() {
    const paper = pageRef.current?.querySelector<HTMLElement>('.resume-paper')
    if (!paper) return
    const d: Design = { ...design }
    const steps: Array<[NumKey, number, number]> = [
      ['sectionGap', 4, -1],
      ['margin', 32, -2],
      ['lineHeight', 1.15, -0.05],
      ['fontSize', 9, -0.5],
    ]
    let count = measurePages(paper, d).count
    for (const [key, min, step] of steps) {
      let value = d[key] ?? DEFAULT_SHOWN[key]
      while (count > 1 && value + step >= min - 1e-9) {
        value = Math.round((value + step) * 100) / 100
        d[key] = value
        applyToPaper(paper, payload, d)
        count = measurePages(paper, d).count
      }
      if (count === 1) break
    }
    if (count === 1) {
      await onSave(d)
      setFitMessage({ ok: true, text: `Fits on one page at ${d.fontSize ?? DEFAULT_SHOWN.fontSize} pt, still easy to read.` })
      return
    }
    // Squeezing to the smallest size still isn't enough: change nothing.
    applyToPaper(paper, payload, design)
    setFitMessage({
      ok: false,
      text: `Even at the smallest readable size (9 pt) this needs ${count} pages, so nothing was changed. Hide an older entry or a few bullets (Edit tab), then try again.`,
    })
  }

  const accent = design.accent
  const lowContrast = accent ? contrastOnWhite(accent) < 4.5 : false

  return (
    <div className="pe-panel pe-design">
      <section className="pe-design-group">
        <h2 className="pe-panel-heading">Format</h2>
        <select
          aria-label="Format"
          value={auto ? 'auto' : template.id}
          disabled={disabled}
          onChange={(event) => onTemplateChange(event.target.value)}
        >
          <option value="auto">Choose for me{auto ? ` (${template.name})` : ''}</option>
          {TEMPLATES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        {auto ? (
          <p className="pe-panel-note">
            <b>{template.name}</b>, chosen for you. {payload.templateReason ?? template.description} It
            changes by itself if your resume does, until you pick one.
          </p>
        ) : (
          <p className="pe-panel-note">
            {template.description}{' '}
            <button
              type="button"
              className="pe-link-button"
              disabled={disabled}
              onClick={() => onTemplateChange('auto')}
            >
              Let us choose
            </button>
          </p>
        )}
      </section>

      <section className="pe-design-group">
        <h2 className="pe-panel-heading">Look</h2>
        <p className="pe-panel-note">
          <b>{look.name}</b>. {look.description}
        </p>
        {!look.atsSafe && (
          <p className="pe-note-warn">
            Some screening software reads this layout out of order. For online applications, pick a look marked
            ATS-safe.
          </p>
        )}
        <LookGallery
          payload={payload}
          current={look.id}
          formatLook={template.look}
          disabled={disabled}
          onPick={pickLook}
        />
      </section>

      <section className="pe-design-group">
        <h2 className="pe-panel-heading">Text</h2>
        <select
          aria-label="Font"
          value={design.font ?? ''}
          disabled={disabled}
          onChange={(event) =>
            event.target.value
              ? void onSave({ font: event.target.value as Design['font'] })
              : void onSave({ ...design, font: undefined }, true)
          }
        >
          <option value="">Look’s font ({FONTS.find(([id]) => id === pageKnobs(payload, { ...design, font: undefined }).font)?.[1]})</option>
          {FONTS.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        {slider('fontSize', 'Size')}
        {slider('sectionGap', 'Space between sections')}
      </section>

      <section className="pe-design-group">
        <h2 className="pe-panel-heading">Colour</h2>
        <div className="pe-swatches" role="radiogroup" aria-label="Accent colour">
          <button
            type="button"
            role="radio"
            aria-checked={!accent}
            className={`pe-swatch pe-swatch-none${!accent ? ' is-on' : ''}`}
            title="Look’s colour"
            aria-label="Look’s colour"
            disabled={disabled}
            onClick={() => void onSave({ ...design, accent: undefined }, true)}
          />
          {ACCENTS.map(([hex, name]) => (
            <button
              key={hex}
              type="button"
              role="radio"
              aria-checked={accent === hex}
              aria-label={name}
              title={name}
              className={`pe-swatch${accent === hex ? ' is-on' : ''}`}
              style={{ background: hex }}
              disabled={disabled}
              onClick={() => void onSave({ accent: hex })}
            />
          ))}
          <label className="pe-swatch pe-swatch-custom" title="Your own colour">
            <input
              type="color"
              aria-label="Your own colour"
              value={accent ?? '#1f2937'}
              disabled={disabled}
              onChange={(event) => onPreview({ ...design, accent: event.target.value })}
              onBlur={(event) => void onSave({ accent: event.target.value })}
            />
          </label>
        </div>
        {lowContrast && (
          <p className="pe-note-warn">This colour is hard to read on white and fades in black-and-white prints.</p>
        )}
      </section>

      <section className="pe-design-group">
        <h2 className="pe-panel-heading">Length</h2>
        <p className="pe-panel-note">
          {pages === 1 ? 'Fits on one page.' : `Runs to ${pages} pages. Dashed lines on the page show where each new page starts.`}
        </p>
        {pages > 1 && (
          <button type="button" disabled={disabled} onClick={() => void fitToOnePage()}>
            Fit to one page
          </button>
        )}
        {fitMessage && <p className={fitMessage.ok ? 'pe-note-ok' : 'pe-note-warn'}>{fitMessage.text}</p>}
      </section>

      <details className="pe-more">
        <summary>More settings</summary>
        <div className="pe-more-body">
          {slider('lineHeight', 'Line height')}
          {slider('margin', 'Margins')}
          <div className="pe-line">
            <span>Paper</span>
            <span className="pe-seg">
              {(['a4', 'letter'] as const).map((paper) => (
                <button
                  key={paper}
                  type="button"
                  className={(design.paper ?? 'a4') === paper ? 'is-on' : undefined}
                  disabled={disabled}
                  onClick={() => void onSave({ paper })}
                >
                  {paper === 'a4' ? 'A4' : 'US Letter'}
                </button>
              ))}
            </span>
          </div>
          {(knobs.header === 'centered' || knobs.header === 'left') && (
          <div className="pe-line">
            <span>Name and contact</span>
            <span className="pe-seg">
              {(['center', 'left'] as const).map((align) => (
                <button
                  key={align}
                  type="button"
                  className={(knobs.header === 'left' ? 'left' : 'center') === align ? 'is-on' : undefined}
                  disabled={disabled}
                  onClick={() => void onSave({ headerAlign: align })}
                >
                  {align === 'center' ? 'Centre' : 'Left'}
                </button>
              ))}
            </span>
          </div>
          )}
          <button
            type="button"
            className="pe-quiet"
            disabled={disabled}
            onClick={() => {
              setFitMessage(null)
              void onSave({ ...(design.look ? { look: design.look } : {}), ...(design.paper ? { paper: design.paper } : {}) }, true)
            }}
          >
            Undo my changes to the look
          </button>
        </div>
      </details>
    </div>
  )
}
