import { useCallback, useRef, useState, type ReactNode } from 'react'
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
import { autoFitOn, useAutoFit } from '../../editor/autoFit'
import { designOf, type Design } from '../../editor/design'
import { PageBreaks } from '../../editor/PageBreaks'
import { TrimCard } from '../../editor/TrimCard'
import { AtsPanel } from '../../editor/AtsPanel'
import { StrengthCard } from '../../editor/StrengthCard'
import { PersonalDetailsForm } from '../resume/PersonalDetailsForm'
import { IntelligencePanel } from '../intelligence'
import { AccountMenu } from './AccountMenu'
import { CommandBar } from './CommandBar'
import { TypeIntake } from './TypeIntake'
import { HistoryPopover } from './HistoryPopover'
import { ThemeToggle } from '../ThemeToggle'
import { motion } from 'motion/react'
import { Toast } from './Toast'
import { useChangedLines } from '../../editor/useChangedLines'
import { ArrowClockwise, ArrowCounterClockwise, DownloadSimple } from '@phosphor-icons/react'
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
  intakeWay: 'talk' | 'type'
  onIntakeWayChange: (way: 'talk' | 'type') => void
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
  intakeWay,
  onIntakeWayChange,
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
  const [tab, setTabState] = useState<'edit' | 'design' | 'tailor'>('edit')
  const [tabDir, setTabDir] = useState(0)
  const setTab = (next: 'edit' | 'design' | 'tailor') => {
    const order = ['edit', 'design', 'tailor']
    setTabDir(Math.sign(order.indexOf(next) - order.indexOf(tab)))
    setTabState(next)
  }
  useChangedLines(payload)
  const pageRef = useRef<HTMLDivElement>(null)
  const editor = usePageEditing({ payload, sessionId, version, onSaved: onPayloadUpdate })
  const realResume = version !== null && sessionId !== 'demo'
  const canEdit = realResume && !contentLocked
  const onOtherResume = (payload.activeResumeId ?? 'main') !== (payload.mainResumeId ?? 'main')
  const save = editor.save
  const intakeOpen = payload.intake?.status === 'in_progress'
  const [designDraft, setDesignDraft] = useState<Design | null>(null)
  /** Phones show one thing at a time: the page, or the tools for the current tab. */
  const [phoneView, setPhoneView] = useState<'page' | 'tools'>('page')
  const [pages, setPages] = useState(1)
  const onCount = useCallback((n: number) => setPages(n), [])
  const basePayload: ResumePayload = designDraft
    ? { ...payload, resume: { ...payload.resume, design: designDraft as Record<string, unknown> } }
    : payload
  const baseDesign = designOf(basePayload)
  const autoSpacing = !designDraft && autoFitOn(baseDesign)
  // Auto spacing: worked out live from how much is on the page, laid over the saved design.
  const fit = useAutoFit({
    payload: basePayload,
    design: baseDesign,
    pageRef,
    enabled: autoSpacing,
  })
  const shownPayload: ResumePayload = fit
    ? { ...basePayload, resume: { ...basePayload.resume, design: { ...baseDesign, ...fit } as Record<string, unknown> } }
    : basePayload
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
    ['edit', 'Edit'],
    ['design', 'Design'],
    ['tailor', 'Tailor'],
  ] as const

  return (
    <main className="pe-shell" data-phone-view={phoneView}>
      <header className="pe-topbar">
        <button type="button" className="pe-brand" onClick={onGoHome} title="Home">
          <span className="pe-brand-mark" aria-hidden="true" />
          <span className="pe-brand-name">Resume Builder</span>
        </button>
        <ResumeSwitcher
          sessionId={sessionId}
          payload={payload}
          enabled={realResume && !contentLocked}
          onPayload={onPayloadUpdate}
          onStatus={onStatus}
        />
        <div className="pe-mode-module">
          <nav className="pe-mode" aria-label="Mode">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={tab === id ? 'is-current' : undefined}
                aria-current={tab === id ? 'page' : undefined}
                onClick={() => setTab(id)}
              >
                {tab === id && (
                  <motion.span
                    layoutId="pe-mode-pill"
                    className="pe-mode-pill"
                    transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                  />
                )}
                <span>{label}</span>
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
            className="pe-key pe-icon"
            title="Undo the last change"
            aria-label="Undo"
            disabled={!realResume}
            onClick={() => void undoOrRedo('undo')}
          >
            <ArrowCounterClockwise size={17} weight="bold" />
          </button>
          <button
            type="button"
            className="pe-key pe-icon"
            title="Redo the last change"
            aria-label="Redo"
            disabled={!realResume}
            onClick={() => void undoOrRedo('redo')}
          >
            <ArrowClockwise size={17} weight="bold" />
          </button>
          <HistoryPopover
            sessionId={sessionId}
            disabled={!realResume}
            onPayload={onPayloadUpdate}
            onStatus={onStatus}
          />
<ThemeToggle className="pe-key pe-theme" />
          {!user && (
            <button type="button" className="pe-key" onClick={onSaveToAccount}>
              Save to account
            </button>
          )}
          <button type="button" className="pe-key-ink pe-pdf" onClick={onDownloadPdf}>
            <DownloadSimple size={16} weight="bold" /> <span className="pe-pdf-label">Download PDF</span>
          </button>
          {user ? (
            <AccountMenu user={user} canConnectAi={realResume} onLogout={onLogout} onStatus={onStatus} />
          ) : (
            <button type="button" className="pe-key" onClick={onOpenAuth}>
              Log in
            </button>
          )}
        </div>
      </header>

      <Toast message={save.message || status} error={save.state === 'error'} />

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
        <motion.aside
          key={tab}
          className="pe-left"
          initial={{ opacity: 0, x: tabDir * 18 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ type: 'spring', stiffness: 420, damping: 36 }}
        >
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
                  <b>{payload.resume.name || 'This resume'}</b> shares facts with your main resume.
                  Fixed dates update everywhere; rewording stays here.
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
              <details className="pe-more" open={contentLocked || intakeOpen}>
                <summary>
                  <span className="pe-step-label">{contentLocked ? 'Contact details' : intakeOpen ? 'Your interview' : 'Contact, voice and AI rewrite'}</span>
                </summary>
                <div className="pe-more-body">
                  {intakeOpen && (
                    <div className="pe-way" role="tablist" aria-label="How to answer">
                      {(['talk', 'type'] as const).map((way) => (
                        <button
                          key={way}
                          type="button"
                          role="tab"
                          aria-selected={intakeWay === way}
                          onClick={() => onIntakeWayChange(way)}
                        >
                          {intakeWay === way && <motion.span layoutId="pe-way-pill" className="pe-way-pill" />}
                          <span>{way === 'talk' ? 'Talk' : 'Type'}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {intakeOpen && intakeWay === 'type' ? (
                    <TypeIntake
                      sessionId={sessionId}
                      disabled={contentLocked || !realResume}
                      onPayload={onPayloadUpdate}
                      onStatus={onStatus}
                    />
                  ) : (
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
                  )}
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
                    onStartVoice={() => {
                      onIntakeWayChange('talk')
                      onStartVoice()
                    }}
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
              autoSpacing={autoSpacing}
              disabled={!canEdit}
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
          {tab === 'tailor' && (
            <AtsPanel
              payload={payload}
              pageRef={pageRef}
              version={`${version}-${JSON.stringify(fit)}`}
              onAddSkill={canEdit ? (groups) => editor.editing.setSkillGroups(groups, true) : undefined}
            />
          )}
        </motion.aside>

        <section className="pe-stage" aria-label="Your resume">
          <div className="paper-stage" ref={pageRef}>
            <ResumePreview
              payload={shownPayload}
              editing={canEdit ? editor.editing : undefined}
            />
            <PageBreaks
              stageRef={pageRef}
              design={design}
              version={`${version}-${JSON.stringify(designDraft)}-${JSON.stringify(fit)}`}
              onCount={onCount}
            />
          </div>
          {canEdit && autoSpacing && fit && pages === 2 && (
            <TrimCard payload={payload} onRemove={(pointId) => void editor.act({ type: 'remove_point', pointId })} />
          )}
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
