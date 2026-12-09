import type { ResumePayload } from '../types/resume'
import { TEMPLATES, templateById } from '../templates/templates'
import { lookOf, type Knobs } from '../templates/looks'
import {
  ACCENTS,
  contrastOnWhite,
  DEFAULT_MARGIN,
  FONTS,
  pageKnobs,
  RANGES,
  type Design,
} from './design'
import { LookGallery } from './LookGallery'
import { SPACING_KEYS } from './autoFit'

type Props = {
  payload: ResumePayload
  design: Design
  pages: number
  /** Auto spacing is on (the page's spacing values are worked out, not the person's). */
  autoSpacing: boolean
  disabled: boolean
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

/**
 * Design tab. The first things people change are up top (template, font, size,
 * spacing, colour, one page); the rest is folded under "More settings".
 */
export function DesignPanel({ payload, design, pages, autoSpacing, disabled, onPreview, onSave, onTemplateChange }: Props) {
  const template = templateById(payload.templateId)
  const auto = payload.templateChoice === 'auto'
  const look = lookOf(payload, design.look ?? null)
  const knobs = pageKnobs(payload, design)
  const DEFAULT_SHOWN = lookDefaults(knobs)

  /** Picking a look starts it fresh: the person's own changes go, the paper size stays. */
  function pickLook(id: string) {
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
          onPointerUp={(event) => saveByHand(key, Number((event.target as HTMLInputElement).value))}
          onKeyUp={(event) => saveByHand(key, Number((event.target as HTMLInputElement).value))}
        />
        <span className="pe-range-value">{shown(key, value)}</span>
      </label>
    )
  }


  /** Moving a spacing slider by hand turns auto spacing off and keeps what the page shows now. */
  function saveByHand(key: NumKey, value: number) {
    const now: Design = {}
    for (const k of SPACING_KEYS) now[k] = design[k] ?? DEFAULT_SHOWN[k]
    void onSave({ ...now, [key]: value, autoFit: false })
  }

  /** Back to auto: the person's own spacing goes, the page fits itself again. */
  function turnAutoOn() {
    const keep: Design = { ...design, autoFit: true }
    for (const k of SPACING_KEYS) delete keep[k]
    void onSave(keep, true)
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
        <label className="pe-switch">
          <input
            type="checkbox"
            checked={autoSpacing}
            disabled={disabled}
            onChange={(event) => (event.target.checked ? turnAutoOn() : void onSave({ autoFit: false }))}
          />
          <span>
            <b>Auto spacing</b>
            <small>Tightens when there is more to say, opens up when there is less. Text stays 9 pt or bigger.</small>
          </span>
        </label>
        <p className="pe-panel-note">
          {pages === 1
            ? 'Fits on one page.'
            : autoSpacing
              ? `Needs ${pages} pages even at the smallest readable size. Hide an older entry or a few bullets (Edit tab) to get to one.`
              : `Runs to ${pages} pages. Dashed lines on the page show where each new page starts. Turn on auto spacing to fit it.`}
        </p>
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
