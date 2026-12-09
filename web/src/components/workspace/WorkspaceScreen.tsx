import { useCallback, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ResumeSwitcher } from './ResumeSwitcher'
import type { AuthUser } from '../../api/authApi'
import type { BasicsInput, ResumePayload } from '../../types/resume'
import { ResumeEditor, ResumePreview, type RewriteControls } from '../resume'
import { AI_DATA_NOTICE } from '../AiDataNotice'
import { CAREER_FIELDS, undoRedo } from '../../api/resumeApi'
import { FloatingToolbar } from '../../editor/FloatingToolbar'
import { SectionsPanel } from '../../editor/SectionsPanel'
import { usePageEditing } from '../../editor/usePageEditing'
import '../../editor/editor.css'
import { templateById } from '../../templates/templates'
import { DesignPanel } from '../../editor/DesignPanel'
import { designOf, type Design } from '../../editor/design'
import { PageBreaks } from '../../editor/PageBreaks'
import { StrengthCard } from '../../editor/StrengthCard'
import { PersonalDetailsForm } from '../resume/PersonalDetailsForm'
import { IntelligencePanel } from '../intelligence'
import { AccountMenu } from './AccountMenu'
import { CommandBar } from './CommandBar'
import { HistoryPopover } from './HistoryPopover'
import { useTheme } from '../../editor/useTheme'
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
  authModal,
}: Props) {
  const [tab, setTab] = useState<'edit' | 'design' | 'tailor'>('edit')
  const pageRef = useRef<HTMLDivElement>(null)
  const editor = usePageEditing({ payload, sessionId, version, onSaved: onPayloadUpdate })
  const realResume = version !== null && sessionId !== 'demo'
  const canEdit = realResume && !contentLocked
  const onOtherResume = (payload.activeResumeId ?? 'main') !== (payload.mainResumeId ?? 'main')
  const save = editor.save
  const [designDraft, setDesignDraft] = useState<Design | null>(null)
  /** Phones show one thing at a time: the page, or the tools for the current tab. */
  const [phoneView, setPhoneView] = useState<'page' | 'tools'>('page')
  const [pages, setPages] = useState(1)
  const onCount = useCallback((n: number) => setPages(n), [])
  const shownPayload: ResumePayload = designDraft
    ? { ...payload, resume: { ...payload.resume, design: designDraft as Record<string, unknown> } }
    : payload
  const design = designOf(shownPayload)

  async function saveDesign(next: Design, replace = false) {
    setDesignDraft(replace ? next : { ...designOf(payload), ...next })
    await editor.act({ type: 'set_design', design: next, replace })
    setDesignDraft(null)
  }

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
    ['edit', '01 edit'],
    ['design', '02 design'],
    ['tailor', '03 tailor'],
  ] as const
  const tabIndex = tabs.findIndex(([id]) => id === tab)
  const { theme, toggle: toggleTheme } = useTheme()

  return (
    <main className="pe-shell" data-phone-view={phoneView}>
      <header className="pe-topbar">
        <button type="button" className="pe-brand" onClick={onGoHome} title="Home">
          resume
          <br />
          builder
        </button>
        <ResumeSwitcher
          sessionId={sessionId}
          payload={payload}
          enabled={realResume && !contentLocked}
          onPayload={onPayloadUpdate}
          onStatus={onStatus}
        />
        <div className="pe-mode-module">
          <nav className="pe-mode" aria-label="Mode" style={{ '--knob': tabIndex } as CSSProperties}>
            <span className="pe-mode-knob" aria-hidden="true" />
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
        </div>
        <div className="pe-keys">
          <span className={`pe-save pe-save-${save.state}`} role="status" aria-live="polite">
            {saveLabel && <span className="pe-led" aria-hidden="true" />}
            {saveLabel.toLowerCase()}
          </span>
          <button
            type="button"
            className="pe-key pe-mono"
            title="Undo the last change"
            aria-label="Undo"
            disabled={!realResume}
            onClick={() => void undoOrRedo('undo')}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" aria-hidden="true">
              <path d="M9 14L4 9l5-5" />
              <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
            </svg>
          </button>
          <button
            type="button"
            className="pe-key pe-mono"
            title="Redo the last change"
            aria-label="Redo"
            disabled={!realResume}
            onClick={() => void undoOrRedo('redo')}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" aria-hidden="true">
              <path d="M15 14l5-5-5-5" />
              <path d="M20 9H10a6 6 0 0 0 0 12h3" />
            </svg>
          </button>
          <HistoryPopover
            sessionId={sessionId}
            disabled={!realResume}
            onPayload={onPayloadUpdate}
            onStatus={onStatus}
          />
          <button
            type="button"
            className="pe-key pe-mono"
            aria-label={theme === 'dark' ? 'Switch to light' : 'Switch to dark'}
            title={theme === 'dark' ? 'Switch to light' : 'Switch to dark'}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? 'lt' : 'dk'}
          </button>
          {!user && (
            <button type="button" className="pe-key" onClick={onSaveToAccount}>
              keep this
            </button>
          )}
          <button type="button" className="pe-key-ink pe-pdf" onClick={onDownloadPdf}>
            pdf <span aria-hidden="true">↓</span>
          </button>
          {user ? (
            <AccountMenu user={user} canConnectAi={realResume} onLogout={onLogout} onStatus={onStatus} />
          ) : (
            <button type="button" className="pe-key pe-mono" onClick={onOpenAuth}>
              log in
            </button>
          )}
        </div>
      </header>

      {(save.message || status) && (
        <div className={`pe-notice${save.state === 'error' ? ' is-error' : ''}`} role="status">
          {save.message || status}
        </div>
      )}

      <div className="pe-phone-switch" role="tablist" aria-label="Show">
        <button
          type="button"
          role="tab"
          aria-selected={phoneView === 'page'}
          className={phoneView === 'page' ? 'is-on' : undefined}
          onClick={() => setPhoneView('page')}
        >
          Page
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={phoneView === 'tools'}
          className={phoneView === 'tools' ? 'is-on' : undefined}
          onClick={() => setPhoneView('tools')}
        >
          {tab === 'edit' ? 'Sections and strength' : tab === 'design' ? 'Design settings' : 'Tailor'}
        </button>
      </div>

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
              {onOtherResume && canEdit && (
                <p className="pe-callout">
                  <b>{payload.resume.name || 'This resume'}</b> shares your entries with your main
                  resume. Dates and details you fix here change on every resume; rewording a point
                  here keeps it on this resume only.
                </p>
              )}
              {!contentLocked && canEdit && (
                <StrengthCard
                  payload={payload}
                  pages={pages}
                  onFit={() => setTab('design')}
                  onContact={() => {
                    const basics = payload.inventory.basics
                    const field = !basics.email ? 'email' : !basics.phone ? 'phone' : null
                    const header = pageRef.current?.querySelector<HTMLElement>('.pe-header')
                    header?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                    if (field) {
                      pageRef.current?.querySelector<HTMLElement>(`[data-edit-id="basics/${field}"]`)?.focus()
                    } else {
                      header?.querySelector<HTMLButtonElement>('.pe-link-add')?.click()
                    }
                  }}
                />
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
                <summary>
                  <span className="pe-step-label">{contentLocked ? '01 contact details' : '03 contact, voice and ai rewrite'}</span>
                </summary>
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
                    compact
                  />
                  <small className="pe-panel-note">{AI_DATA_NOTICE}</small>
                </div>
              </details>
            </>
          )}

          {tab === 'design' && (
            <DesignPanel
              payload={payload}
              design={design}
              pages={pages}
              disabled={!canEdit}
              pageRef={pageRef}
              onPreview={setDesignDraft}
              onSave={saveDesign}
              onTemplateChange={onTemplateChange}
            />
          )}

          {tab === 'tailor' && (
            <IntelligencePanel
              sessionId={sessionId}
              payload={payload}
              contentLocked={contentLocked}
              onPayload={onPayloadUpdate}
              onStatus={onStatus}
            />
          )}
        </aside>

        <section className="pe-stage" aria-label="Your resume">
          <div className="paper-stage" ref={pageRef}>
            <ResumePreview
              payload={shownPayload}
              editing={canEdit ? editor.editing : undefined}
            />
            <PageBreaks
              stageRef={pageRef}
              design={design}
              version={`${version}-${JSON.stringify(designDraft)}`}
              onCount={onCount}
            />
          </div>
          {canEdit && <FloatingToolbar pageRef={pageRef} />}
          {canEdit && (
            <CommandBar sessionId={sessionId} disabled={!canEdit} onPayload={onPayloadUpdate} onStatus={onStatus} />
          )}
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
