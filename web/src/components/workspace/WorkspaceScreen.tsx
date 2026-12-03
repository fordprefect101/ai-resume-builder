import { useRef, useState, type ReactNode } from 'react'
import type { AuthUser } from '../../api/authApi'
import type { BasicsInput, ResumePayload } from '../../types/resume'
import { ResumeEditor, ResumePreview, type RewriteControls } from '../resume'
import { AI_DATA_NOTICE } from '../AiDataNotice'
import { CAREER_FIELDS, undoRedo } from '../../api/resumeApi'
import { FloatingToolbar } from '../../editor/FloatingToolbar'
import { SectionsPanel } from '../../editor/SectionsPanel'
import { usePageEditing } from '../../editor/usePageEditing'
import '../../editor/editor.css'
import { TEMPLATES, templateById } from '../../templates/templates'
import { PersonalDetailsForm } from '../resume/PersonalDetailsForm'
import { IntelligencePanel } from '../intelligence'
import { VoiceOrb, type VoiceMood } from '../voice'

type Props = {
  rewrite: RewriteControls
  user: AuthUser | null
  payload: ResumePayload
  status: string
  sessionId: string
  payloadText: string
  version: number | null
  busyAction: string
  contentLocked: boolean
  voiceActive: boolean
  voiceMood: VoiceMood
  voiceCaption: string
  transcriptLog: string[]
  onConfirmBasics: (basics: BasicsInput) => void
  onBasicsDirtyChange: (dirty: boolean) => void
  onMoveSection: (section: string, direction: -1 | 1) => void
  onMoveItem: (section: string, itemId: string, direction: -1 | 1) => void
  onToggleItem: (section: string, itemId: string, included: boolean) => void
  onCareerFieldChange: (field: string) => void
  onTemplateChange: (templateId: string) => void
  onSavePersonalDetails: (
    personalDetails: Record<string, string>,
    declaration: { include: boolean; text: string; place: string }
  ) => Promise<void>
  onStartVoice: () => void
  onStopVoice: () => void
  onSaveToAccount: () => void
  onDownloadPdf: () => void
  onLogout: () => void
  onOpenAuth: () => void
  onGoHome: () => void
  onSessionIdChange: (value: string) => void
  onPayloadTextChange: (value: string) => void
  onLoad: () => void
  onSaveJson: () => void
  onPayloadUpdate: (payload: unknown, version: number) => void
  onStatus: (msg: string) => void
  activeVariantId: string | null
  onVariantChange: (id: string | null) => void
  authModal: ReactNode
}

export function WorkspaceScreen({
  user,
  payload,
  status,
  sessionId,
  payloadText,
  version,
  busyAction,
  contentLocked,
  voiceActive,
  voiceMood,
  voiceCaption,
  transcriptLog,
  onConfirmBasics,
  onBasicsDirtyChange,
  onMoveSection,
  onMoveItem,
  onToggleItem,
  onCareerFieldChange,
  onTemplateChange,
  onSavePersonalDetails,
  onStartVoice,
  onStopVoice,
  onSaveToAccount,
  onDownloadPdf,
  onLogout,
  onOpenAuth,
  onGoHome,
  onSessionIdChange,
  onPayloadTextChange,
  onLoad,
  onSaveJson,
  onPayloadUpdate,
  rewrite,
  onStatus,
  activeVariantId,
  onVariantChange,
  authModal,
}: Props) {
  const [tab, setTab] = useState<'edit' | 'design' | 'tailor'>('edit')
  const pageRef = useRef<HTMLDivElement>(null)
  const editor = usePageEditing({ payload, sessionId, version, onSaved: onPayloadUpdate })
  const realResume = version !== null && sessionId !== 'demo'
  const canEdit = realResume && !contentLocked && !activeVariantId
  const save = editor.save

  async function undoOrRedo(which: 'undo' | 'redo') {
    await save.flush()
    try {
      const res = await undoRedo(sessionId, which)
      onPayloadUpdate(res.payload, res.version)
      onStatus(which === 'undo' ? 'Undid the last change' : 'Redid the change')
    } catch (err) {
      const message = err instanceof Error ? err.message : ''
      onStatus(
        message.startsWith('nothing_to')
          ? which === 'undo' ? 'Nothing to undo' : 'Nothing to redo'
          : message || 'That did not work'
      )
    }
  }

  const saveLabel =
    save.state === 'saving' || save.state === 'pending'
      ? 'Saving…'
      : save.state === 'saved'
        ? 'Saved'
        : save.state === 'error'
          ? 'Not saved'
          : ''

  const tabs = [
    ['edit', 'Edit'],
    ['design', 'Design'],
    ['tailor', 'Tailor'],
  ] as const

  return (
    <main className="pe-shell">
      <header className="pe-topbar">
        <div className="pe-topbar-left">
          <button type="button" className="pe-home" onClick={onGoHome} title="Home">
            Resume
          </button>
          <span className="pe-doc-title">{payload.resume.title || 'General Resume'}</span>
        </div>
        <nav className="pe-tabs" aria-label="Mode">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={tab === id ? 'is-current' : undefined}
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="pe-topbar-right">
          <span className={`pe-save pe-save-${save.state}`} role="status" aria-live="polite">
            {saveLabel}
          </span>
          <button
            type="button"
            className="pe-quiet"
            title="Undo the last change"
            disabled={!realResume}
            onClick={() => void undoOrRedo('undo')}
          >
            Undo
          </button>
          <button
            type="button"
            className="pe-quiet"
            title="Redo the last change"
            disabled={!realResume}
            onClick={() => void undoOrRedo('redo')}
          >
            Redo
          </button>
          {!user && (
            <button type="button" onClick={onSaveToAccount}>
              Keep this
            </button>
          )}
          <button type="button" className="pe-primary" onClick={onDownloadPdf}>
            Download PDF
          </button>
          {user ? (
            <button type="button" className="pe-quiet" onClick={onLogout} title={user.email}>
              Log out
            </button>
          ) : (
            <button type="button" className="pe-quiet" onClick={onOpenAuth}>
              Log in
            </button>
          )}
        </div>
      </header>

      {(save.message || status) && (
        <div className={`pe-notice${save.state === 'error' ? ' is-error' : ''}`} role="status">
          {save.message || status}
        </div>
      )}

      <div className="pe-body">
        <aside className="pe-left">
          {tab === 'edit' && (
            <>
              {contentLocked && realResume && (
                <p className="pe-callout">
                  Check your contact details below, then press “Save and confirm”. After that you
                  can type straight on the page.
                </p>
              )}
              {activeVariantId && (
                <p className="pe-callout">
                  You are looking at a tailored copy. It can’t be typed on;{' '}
                  <button type="button" className="pe-link-button" onClick={() => onVariantChange(null)}>
                    edit the main resume
                  </button>
                  .
                </p>
              )}
              {!contentLocked && (
                <SectionsPanel
                  payload={payload}
                  editor={editor}
                  disabled={!canEdit}
                  onJump={(key) =>
                    pageRef.current
                      ?.querySelector(`[data-pe-section-block="${key}"]`)
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                />
              )}
              <details className="pe-more" open={contentLocked}>
                <summary>{contentLocked ? 'Contact details' : 'Contact details, voice and AI rewrite'}</summary>
                <div className="pe-more-body">
                  <div className="pe-voice">
                    <VoiceOrb mood={voiceMood} caption={voiceCaption} size="sm" />
                    {voiceActive ? (
                      <button type="button" onClick={onStopVoice}>
                        Stop voice
                      </button>
                    ) : (
                      <button type="button" disabled={contentLocked} onClick={onStartVoice}>
                        Talk it through
                      </button>
                    )}
                  </div>
                  <label className="pe-field-row">
                    <span>Your field</span>
                    <select
                      value={payload.careerField ?? 'general'}
                      onChange={(event) => onCareerFieldChange(event.target.value)}
                    >
                      {CAREER_FIELDS.map((field) => (
                        <option key={field.id} value={field.id}>
                          {field.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {templateById(payload.templateId).personalDetails && (
                    <PersonalDetailsForm
                      key={sessionId}
                      payload={payload}
                      disabled={contentLocked}
                      onSave={onSavePersonalDetails}
                    />
                  )}
                  <ResumeEditor
                    payload={payload}
                    sessionId={sessionId}
                    busyAction={busyAction}
                    contentLocked={contentLocked}
                    onConfirmBasics={onConfirmBasics}
                    onBasicsDirtyChange={onBasicsDirtyChange}
                    onMoveSection={onMoveSection}
                    onMoveItem={onMoveItem}
                    onToggleItem={onToggleItem}
                    onStartVoice={onStartVoice}
                    rewrite={rewrite}
                  />
                  <small className="pe-panel-note">{AI_DATA_NOTICE}</small>
                </div>
              </details>
            </>
          )}

          {tab === 'design' && (
            <div className="pe-panel">
              <h2 className="pe-panel-heading">Template</h2>
              <label className="pe-field-row">
                <span className="visually-hidden">Template</span>
                <select
                  value={templateById(payload.templateId).id}
                  onChange={(event) => onTemplateChange(event.target.value)}
                >
                  {(['General', 'Industry'] as const).map((group) => (
                    <optgroup key={group} label={group}>
                      {TEMPLATES.filter((t) => t.group === group).map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <p className="pe-panel-note">{templateById(payload.templateId).description}</p>
              <p className="pe-panel-note">Font, spacing, margins and colour settings come next.</p>
            </div>
          )}

          {tab === 'tailor' && (
            <IntelligencePanel
              sessionId={sessionId}
              payload={payload}
              contentLocked={contentLocked}
              onPayload={onPayloadUpdate}
              onStatus={onStatus}
              activeVariantId={activeVariantId}
              onVariantChange={onVariantChange}
            />
          )}
        </aside>

        <section className="pe-stage" aria-label="Your resume">
          <div className="paper-stage" ref={pageRef}>
            <ResumePreview
              payload={payload}
              variantId={activeVariantId}
              editing={canEdit ? editor.editing : undefined}
            />
          </div>
          {canEdit && <FloatingToolbar pageRef={pageRef} editor={editor} />}
        </section>
      </div>

      {import.meta.env.DEV && (
        <details className="developer-tools">
          <summary>
            Developer tools (for debugging){version !== null ? ` · v${version}` : ''}
          </summary>
          <div className="developer-toolbar">
            <label>
              Session ID
              <input
                value={sessionId}
                onChange={(event) => onSessionIdChange(event.target.value)}
              />
            </label>
            <button type="button" onClick={onLoad}>
              Load
            </button>
            <button type="button" onClick={onSaveJson}>
              Save JSON
            </button>
          </div>
          <details>
            <summary>Realtime event log</summary>
            <pre>
              {transcriptLog.join('\n') || 'Transcript events will appear here'}
            </pre>
          </details>
          <textarea
            value={payloadText}
            onChange={(event) => onPayloadTextChange(event.target.value)}
            rows={20}
          />
        </details>
      )}
      {authModal}
    </main>
  )
}
