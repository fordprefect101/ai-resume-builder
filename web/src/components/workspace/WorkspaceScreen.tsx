import type { ReactNode } from 'react'
import type { AuthUser } from '../../api/authApi'
import type { BasicsInput, ResumePayload } from '../../types/resume'
import { ResumeEditor, ResumePreview, type RewriteControls } from '../resume'
import { AI_DATA_NOTICE } from '../AiDataNotice'
import { CAREER_FIELDS } from '../../api/resumeApi'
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
  return (
    <main className="builder-workspace">
      <header className="builder-toolbar">
        <div className="toolbar-title">
          <p className="eyebrow">Your resume</p>
          <h1>{payload.resume.title || 'General Resume'}</h1>
        </div>
        <div className="toolbar-actions">
          <div className="toolbar-voice">
            <VoiceOrb mood={voiceMood} caption={voiceCaption} size="sm" />
            {voiceActive ? (
              <button type="button" onClick={onStopVoice}>
                Stop voice
              </button>
            ) : (
              <button
                className="primary-action"
                type="button"
                disabled={contentLocked}
                onClick={onStartVoice}
              >
                Start voice
              </button>
            )}
          </div>
          <button type="button" onClick={onSaveToAccount}>
            {user ? 'Save' : 'Keep this'}
          </button>
          <button type="button" onClick={onDownloadPdf}>
            Download PDF
          </button>
          {user ? (
            <>
              <span className="account-chip toolbar">{user.email}</span>
              <button className="ghost-action" type="button" onClick={onLogout}>
                Log out
              </button>
            </>
          ) : (
            <button type="button" onClick={onOpenAuth}>
              Log in
            </button>
          )}
          <button className="ghost-action" type="button" onClick={onGoHome}>
            Home
          </button>
        </div>
      </header>

      <div className="builder-status" role="status">
        <span>{status || 'Your changes stay with this resume as you go.'}</span>
      </div>
      <div className="builder-status career-field">
        <label>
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
        <small>New points are written the way your field expects.</small>
      </div>
      <div className="builder-status">
        <small>{AI_DATA_NOTICE}</small>
      </div>

      <div className="builder-split builder-split-v2">
        <div className="builder-left">
          <IntelligencePanel
            sessionId={sessionId}
            payload={payload}
            contentLocked={contentLocked}
            onPayload={onPayloadUpdate}
            onStatus={onStatus}
            activeVariantId={activeVariantId}
            onVariantChange={onVariantChange}
          />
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
        </div>
        <section className="preview-pane">
          <div className="preview-pane-heading">
            <div>
              <p className="eyebrow">Live preview</p>
              <h2>Your document</h2>
            </div>
            <label className="template-picker">
              <span>Template</span>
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
              <small>{templateById(payload.templateId).description}</small>
            </label>
            <span>{activeVariantId ? 'Variant view' : 'Default view'}</span>
          </div>
          <div className="paper-stage">
            <ResumePreview payload={payload} variantId={activeVariantId} />
          </div>
        </section>
      </div>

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
      {authModal}
    </main>
  )
}
