import { useEffect, useRef, useState } from 'react'
import { track } from './api/track'
import {
  claimResume,
  GOOGLE_START_URL,
  getMe,
  logout,
  verifyEmail,
  type AuthUser,
} from './api/authApi'
import {
  getResume,
  putResume,
  reorderResumeItems,
  reorderResumeSections,
  setItemIncluded,
  updateResumeBasics,
  startIntake,
  importResumePdf,
  setCareerField,
  setTemplate,
  setPersonalDetails,
} from './api/resumeApi'
import { AuthModal } from './components/auth'
import { LandingScreen } from './components/landing'
import { WorkspaceScreen } from './components/workspace'
import type { VoiceMood } from './components/voice'
import { EMPTY_PAYLOAD } from './constants/emptyPayload'
import {
  isBasicsVerified,
  isResumePayload,
  type BasicsInput,
  type ResumePayload,
} from './types/resume'
import { startRealtimeSession, type RealtimeHandles } from './voice/realtimeSession'
import {
  handleToolCallEvent,
  notePersonTurn,
  resetPersonTurns,
  toolsAreRunning,
} from './voice/handleRealtimeTools'
import { useAutoRewrite } from './components/resume'
import './styles/app.css'

// Voice events that mean the assistant's reply has started playing. With a WebRTC
// call the audio itself arrives on the media track; these names are confirmed by
// the "voice event type seen" lines in the browser console during a session.
const FIRST_SOUND_EVENTS = new Set([
  'output_audio_buffer.started',
  'response.output_audio.delta',
  'response.audio.delta',
])

function App() {
  const [screen, setScreen] = useState<'landing' | 'workspace'>('landing')
  const [sessionId, setSessionId] = useState('demo')
  const [payloadText, setPayloadText] = useState(
    JSON.stringify(EMPTY_PAYLOAD, null, 2)
  )
  const [payload, setPayload] = useState<ResumePayload>(EMPTY_PAYLOAD)
  const [busyAction, setBusyAction] = useState('')
  const [basicsDirty, setBasicsDirty] = useState(false)
  const basicsDirtyRef = useRef(false)
  basicsDirtyRef.current = basicsDirty
  const [importing, setImporting] = useState(false)
  const [version, setVersion] = useState<number | null>(null)
  const [status, setStatus] = useState('')
  const voiceRef = useRef<RealtimeHandles | null>(null)
  const [voiceActive, setVoiceActive] = useState(false)
  const [voiceMood, setVoiceMood] = useState<VoiceMood>('idle')
  const [voiceCaption, setVoiceCaption] = useState('Ready when you are.')
  // How the person answers the first interview: by voice, or typed in a chat.
  const [intakeWay, setIntakeWay] = useState<'talk' | 'type'>('talk')
  const [transcriptLog, setTranscriptLog] = useState<string[]>([])
  const [user, setUser] = useState<AuthUser | null>(null)
  const [authOpen, setAuthOpen] = useState(false)
  const [authTitle, setAuthTitle] = useState('Log in')
  const [resetToken, setResetToken] = useState('')
  const sessionIdRef = useRef(sessionId)
  sessionIdRef.current = sessionId
  const contentLocked = !isBasicsVerified(payload) || basicsDirty
  // A "confirm your details" prompt is done once they are confirmed, however that
  // happened (the form, or editing the name and contact on the page).
  const shownStatus = !contentLocked && /confirm your personal details/i.test(status) ? '' : status
  const rewrite = useAutoRewrite(
    payload,
    sessionId,
    screen === 'workspace' && version !== null,
    voiceActive,
    handlePayloadUpdate
  )
  const doneTimer = useRef<number | null>(null)
  // Speed baseline: when the person last stopped talking, and which voice events exist.
  const speechStoppedAt = useRef<number | null>(null)
  const seenEventTypes = useRef(new Set<string>())

  function logTiming(line: string) {
    console.info('[timing]', line)
    setTranscriptLog((prev) => [...prev.slice(-50), `timing: ${line}`])
  }

  function setVoice(mood: VoiceMood, caption?: string) {
    setVoiceMood(mood)
    if (caption) setVoiceCaption(caption)
    else if (mood === 'idle') setVoiceCaption('Ready when you are.')
    else if (mood === 'listening') setVoiceCaption("I'm listening.")
    else if (mood === 'understanding')
      setVoiceCaption("I'm piecing this together…")
    else if (mood === 'clarifying')
      setVoiceCaption('Tell me a little more about that.')
    else if (mood === 'done') setVoiceCaption("Nice. I've got it.")
  }

  useEffect(() => {
    if (!contentLocked || !voiceRef.current) return
    voiceRef.current.stop()
    voiceRef.current = null
    setVoiceActive(false)
    setVoice('idle')
  }, [contentLocked])

  useEffect(() => {
    track('visit')
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const verifyToken = params.get('verify')
    const reset = params.get('reset')
    const google = params.get('google')

    async function boot() {
      if (verifyToken) {
        try {
          const result = await verifyEmail(verifyToken)
          if (result.user) setUser(result.user)
          setStatus('Email verified')
          const pending = localStorage.getItem('pendingClaimSessionId')
          if (pending && pending !== 'demo') {
            try {
              const claimed = await claimResume(pending)
              localStorage.removeItem('pendingClaimSessionId')
              if (claimed.sessionId && claimed.payload) {
                setSessionId(claimed.sessionId)
                sessionIdRef.current = claimed.sessionId
                applyPayload(claimed.payload)
                setVersion(claimed.version ?? null)
                setScreen('workspace')
                setStatus('Resume saved to your account')
              }
            } catch (err) {
              setStatus(
                err instanceof Error ? err.message : 'Could not save to this account'
              )
            }
          }
        } catch (err) {
          setStatus(err instanceof Error ? err.message : 'Could not verify email')
          setAuthOpen(true)
        }
        window.history.replaceState({}, '', window.location.pathname)
      }
      if (reset) {
        setResetToken(reset)
        setAuthTitle('Reset password')
        setAuthOpen(true)
        window.history.replaceState({}, '', window.location.pathname)
      }
      if (google) window.history.replaceState({}, '', window.location.pathname)
      try {
        const me = await getMe()
        if (me && google === 'ok') await handleAuthenticated(me)
        else if (me) setUser(me)
        else if (google === 'failed') setStatus('Google sign-in did not work. Try again, or use your email.')
      } catch {
        /* stay logged out */
      }
    }

    void boot()
    // Runs once when the page loads; the handlers it calls only read refs and set state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function applyPayload(nextPayload: unknown) {
    if (!isResumePayload(nextPayload)) {
      throw new Error('Server returned an invalid resume payload')
    }
    setPayload(nextPayload)
    setPayloadText(JSON.stringify(nextPayload, null, 2))
  }

  async function handleStartVoice(
    targetSessionId = sessionIdRef.current,
    options?: { skipGate?: boolean }
  ) {
    if (!options?.skipGate && contentLocked) {
      setStatus('Confirm your personal details before starting voice')
      setVoice('clarifying', 'Confirm your details first, then we can talk.')
      return
    }
    try {
      setVoice('understanding', 'Connecting…')
      sessionIdRef.current = targetSessionId
      resetPersonTurns()
      const holder: { current: RealtimeHandles | null } = { current: null }

      const handles = await startRealtimeSession(targetSessionId, async (event) => {
        const type = String(event.type ?? '')

        if (!seenEventTypes.current.has(type)) {
          seenEventTypes.current.add(type)
          console.info('[timing] voice event type seen:', type)
        }
        if (type === 'input_audio_buffer.speech_stopped') {
          speechStoppedAt.current = performance.now()
        } else if (speechStoppedAt.current !== null && FIRST_SOUND_EVENTS.has(type)) {
          const gapMs = Math.round(performance.now() - speechStoppedAt.current)
          speechStoppedAt.current = null
          logTiming(`reply started ${(gapMs / 1000).toFixed(2)} s after you stopped talking`)
        }

        if (
          type.includes('transcript') ||
          type.includes('transcription') ||
          type === 'response.output_audio_transcript.done' ||
          type === 'conversation.item.input_audio_transcription.completed'
        ) {
          setTranscriptLog((prev) => [
            ...prev.slice(-50),
            `${type}: ${JSON.stringify(event).slice(0, 200)}`,
          ])
        }

        notePersonTurn(event)

        if (type === 'response.function_call_arguments.done') {
          setVoice('understanding')
        }

        if (holder.current?.dc) {
          await handleToolCallEvent(
            holder.current.dc,
            sessionIdRef.current,
            event,
            (result) => {
              const nextPayload = (result as { payload?: unknown })?.payload
              if (nextPayload) {
                applyPayload(nextPayload)
                setStatus('Got it — your resume updated')
                if (doneTimer.current) window.clearTimeout(doneTimer.current)
                setVoice('done')
                doneTimer.current = window.setTimeout(() => {
                  if (voiceRef.current) setVoice('listening')
                }, 1600)
                const intakeStatus = (
                  nextPayload as { intake?: { status?: string } }
                ).intake?.status
                if (intakeStatus === 'complete') {
                  setVoice(
                    'done',
                    'Nice. Intake is done — stop voice, then start again to edit.'
                  )
                }
              }
            },
            (timing) => {
              logTiming(
                `${timing.name} took ${(timing.ms / 1000).toFixed(2)} s round trip, ` +
                  `${timing.charsToAssistant.toLocaleString()} characters handed to the assistant` +
                  (timing.ok ? '' : ' (failed)')
              )
            },
            () => void endCallWhenQuiet(holder.current)
          )
        }
      }, () => void endCallAtTimeLimit(holder.current))

      holder.current = handles
      voiceRef.current = handles
      setVoiceActive(true)
      setVoice(
        'listening',
        handles.mode === 'intake'
          ? "I'm listening — tell me about your skills."
          : "I'm listening — what should we change?"
      )
    } catch (err) {
      setVoiceActive(false)
      setVoice(
        'clarifying',
        err instanceof Error ? err.message : 'Voice could not start'
      )
      // Voice needs an account: keep this resume so it follows them after they sign up.
      if ((err as { status?: number }).status === 401 && targetSessionId !== 'demo') {
        localStorage.setItem('pendingClaimSessionId', targetSessionId)
        openAuth('Keep this resume and use voice')
      }
    }
  }

  async function handleCareerField(field: string) {
    try {
      const data = await setCareerField(sessionIdRef.current, field)
      handlePayloadUpdate(data.payload, data.version)
      setStatus('Field saved. New and rewritten points will follow it.')
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not save your field')
    }
  }

  async function handleTemplate(templateId: string) {
    try {
      const data = await setTemplate(sessionIdRef.current, templateId)
      handlePayloadUpdate(data.payload, data.version)
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not change the template')
    }
  }

  async function handleSavePersonalDetails(
    personalDetails: Record<string, string>,
    declaration: { include: boolean; text: string; place: string }
  ) {
    try {
      const data = await setPersonalDetails(sessionIdRef.current, personalDetails, declaration)
      handlePayloadUpdate(data.payload, data.version)
      setStatus('Personal details saved')
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not save personal details')
    }
  }

  async function handleImportPdf(file: File) {
    try {
      setImporting(true)
      setStatus('')
      const data = await importResumePdf(file)
      track('resume_started', { way: 'pdf' })
      setSessionId(data.sessionId)
      sessionIdRef.current = data.sessionId
      applyPayload(data.payload)
      setVersion(data.version)
      setBasicsDirty(false)
      setScreen('workspace')
      setVoice('clarifying', 'Check your details, then we can talk.')
      if (data.needsReview?.length) {
        setStatus('Resume imported. Still sorting a section, you can keep working.')
        void followImportCleanup(data.sessionId, data.version)
      } else {
        setStatus(
          isBasicsVerified(data.payload as ResumePayload)
            ? 'Resume imported.'
            : 'Resume imported. Confirm your personal details to continue.'
        )
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not read that PDF')
    } finally {
      setImporting(false)
    }
  }

  // The AI sorts unclear sections in the background. Show the result when it lands.
  async function followImportCleanup(id: string, fromVersion: number) {
    let seen = fromVersion
    for (let i = 0; i < 60; i += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 5000))
      if (sessionIdRef.current !== id) return
      try {
        const data = await getResume(id)
        if (data.version === seen) continue
        seen = data.version
        if (basicsDirtyRef.current) continue // never replace a form being typed in
        handlePayloadUpdate(data.payload, data.version)
        if (!JSON.stringify(data.payload).includes('"Needs review"')) {
          setStatus('Your imported resume is fully sorted.')
          return
        }
      } catch {
        /* try again on the next round */
      }
    }
    setStatus('One section still says "Needs review". Your text is safe there to edit.')
  }

  async function handleVoiceIntake(way: 'talk' | 'type' = 'talk') {
    setIntakeWay(way)
    try {
      setStatus('Setting up your workspace…')
      const data = await startIntake()
      track('resume_started', { way })
      setSessionId(data.sessionId)
      sessionIdRef.current = data.sessionId
      applyPayload(data.payload)
      setVersion(data.version)
      setBasicsDirty(false)
      setScreen('workspace')
      setStatus('Confirm your personal details to start')
      setVoice(
        'clarifying',
        way === 'type' ? 'Confirm your details first, then type your answers.' : 'Confirm your details first, then we can talk.'
      )
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not start')
    }
  }

  // The assistant asked to hang up: let the goodbye finish and any tool call end, then stop
  // exactly as the button does.
  async function endCallWhenQuiet(handles: RealtimeHandles | null) {
    if (!handles) return
    for (let i = 0; i < 40; i += 1) {
      await handles.waitForSilence()
      if (!toolsAreRunning()) break
      await new Promise((resolve) => window.setTimeout(resolve, 250))
    }
    if (voiceRef.current !== handles) return // already stopped by the button
    handleStopVoice()
    setStatus('Call ended')
    setVoice('done', 'All done — your resume is ready to review.')
  }

  // The time limit is firm: a running tool gets up to 10 seconds to finish, then the call ends.
  async function endCallAtTimeLimit(handles: RealtimeHandles | null) {
    if (!handles) return
    for (let i = 0; i < 40 && toolsAreRunning(); i += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 250))
    }
    if (voiceRef.current !== handles) return // already stopped
    handleStopVoice()
    setStatus('Call ended at the time limit')
    setVoice('done', 'That call reached its time limit. Start another to continue.')
  }

  function handleStopVoice() {
    voiceRef.current?.stop()
    voiceRef.current = null
    setVoiceActive(false)
    setVoice('idle')
  }

  function handlePayloadUpdate(nextPayload: unknown, nextVersion: number) {
    applyPayload(nextPayload)
    setVersion(nextVersion)
  }

  async function handleLoad() {
    try {
      setStatus('Loading…')
      const data = await getResume(sessionId)
      applyPayload(data.payload)
      setVersion(data.version)
      setStatus(`Loaded version ${data.version}`)
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Load failed')
    }
  }

  async function handleSave() {
    try {
      setStatus('Saving…')
      const next = JSON.parse(payloadText)
      const data = await putResume(sessionId, next)
      applyPayload(data.payload)
      setVersion(data.version)
      setStatus(`Saved version ${data.version}`)
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Save failed')
    }
  }

  async function handleToggleItem(
    section: string,
    itemId: string,
    currentlyIncluded: boolean
  ) {
    const actionKey = `${section}:${itemId}`
    try {
      setBusyAction(actionKey)
      const data = await setItemIncluded(
        sessionIdRef.current,
        section,
        itemId,
        !currentlyIncluded
      )
      applyPayload(data.payload)
      setVersion(data.version)
      setStatus(currentlyIncluded ? 'Hidden from resume' : 'Shown on resume')
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not update item')
    } finally {
      setBusyAction('')
    }
  }

  async function handleMoveSection(section: string, direction: -1 | 1) {
    const current = payload.resume.sectionOrder
    const index = current.indexOf(section)
    const target = index + direction
    if (index < 0 || target < 0 || target >= current.length) return

    const nextOrder = [...current]
    const moved = nextOrder[index]
    nextOrder[index] = nextOrder[target]
    nextOrder[target] = moved

    try {
      setBusyAction(`order:${section}`)
      const data = await reorderResumeSections(
        sessionIdRef.current,
        nextOrder
      )
      applyPayload(data.payload)
      setVersion(data.version)
      setStatus('Section order updated')
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not reorder sections')
    } finally {
      setBusyAction('')
    }
  }

  async function handleMoveItem(
    section: string,
    itemId: string,
    direction: -1 | 1
  ) {
    const items = payload.inventory.sections[section]?.items ?? []
    const current = items.map((item) => item.id)
    const index = current.indexOf(itemId)
    const target = index + direction
    if (index < 0 || target < 0 || target >= current.length) return

    const nextOrder = [...current]
    const moved = nextOrder[index]
    nextOrder[index] = nextOrder[target]
    nextOrder[target] = moved

    try {
      setBusyAction(`item-order:${section}:${itemId}`)
      const data = await reorderResumeItems(
        sessionIdRef.current,
        section,
        nextOrder
      )
      applyPayload(data.payload)
      setVersion(data.version)
      setStatus('Item order updated')
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not reorder items')
    } finally {
      setBusyAction('')
    }
  }

  async function handleConfirmBasics(basics: BasicsInput) {
    try {
      setBusyAction('basics')
      const data = await updateResumeBasics(sessionIdRef.current, basics)
      applyPayload(data.payload)
      setVersion(data.version)
      setBasicsDirty(false)
      const intakeStatus = (
        data.payload as { intake?: { status?: string } }
      ).intake?.status
      setStatus('Personal details confirmed')
      setVoice('done', 'Details confirmed. Ready when you are.')
      if (intakeStatus === 'in_progress' && intakeWay === 'talk') {
        await handleStartVoice(sessionIdRef.current, { skipGate: true })
      }
    } catch (err) {
      setStatus(
        err instanceof Error ? err.message : 'Could not save personal details'
      )
    } finally {
      setBusyAction('')
    }
  }

  function openAuth(title: string) {
    setAuthTitle(title)
    setAuthOpen(true)
  }

  async function handleAuthenticated(nextUser: AuthUser) {
    setUser(nextUser)
    setAuthOpen(false)
    const pending = localStorage.getItem('pendingClaimSessionId')
    if (pending && pending !== 'demo') {
      try {
        const claimed = await claimResume(pending)
        localStorage.removeItem('pendingClaimSessionId')
        if (claimed.sessionId && claimed.payload) {
          setSessionId(claimed.sessionId)
          sessionIdRef.current = claimed.sessionId
          applyPayload(claimed.payload)
          setVersion(claimed.version ?? null)
          setScreen('workspace')
          setStatus('Resume saved to your account')
          setUser({ ...nextUser, resumeSessionId: claimed.sessionId })
        }
      } catch (err) {
        localStorage.removeItem('pendingClaimSessionId')
        setStatus(err instanceof Error ? err.message : 'Could not save to this account')
        if (!nextUser.resumeSessionId) return
      }
      if (!nextUser.resumeSessionId || sessionIdRef.current === nextUser.resumeSessionId) return
    }
    if (nextUser.resumeSessionId) {
      try {
        const data = await getResume(nextUser.resumeSessionId)
        setSessionId(data.sessionId)
        sessionIdRef.current = data.sessionId
        applyPayload(data.payload)
        setVersion(data.version)
        setScreen('workspace')
        setStatus(`Welcome back, ${nextUser.email}`)
      } catch (err) {
        setStatus(err instanceof Error ? err.message : 'Could not open your resume')
      }
    }
  }

  async function handleSaveToAccount() {
    const currentId = sessionIdRef.current
    if (!currentId || currentId === 'demo') {
      setStatus('Start a resume before saving')
      return
    }
    if (!user) {
      localStorage.setItem('pendingClaimSessionId', currentId)
      openAuth('Keep this resume')
      return
    }
    try {
      const claimed = await claimResume(currentId)
      if (claimed.sessionId && claimed.payload) {
        setSessionId(claimed.sessionId)
        sessionIdRef.current = claimed.sessionId
        applyPayload(claimed.payload)
        setVersion(claimed.version ?? null)
      }
      setUser({ ...user, resumeSessionId: claimed.sessionId ?? currentId })
      setStatus('Saved to your account')
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not save to this account')
    }
  }

  function handleDownloadPdf() {
    const currentId = sessionIdRef.current
    if (!currentId || currentId === 'demo') {
      setStatus('Start a resume before downloading')
      return
    }
    // Same rule as Save: a guest signs up or logs in first.
    if (!user) {
      localStorage.setItem('pendingClaimSessionId', currentId)
      openAuth('Log in to download your resume')
      return
    }
    // The print stylesheet shows only the resume page; "Save as PDF" keeps the text selectable.
    track('pdf_download')
    window.print()
  }

  async function handleLogout() {
    handleStopVoice()
    await logout().catch(() => undefined)
    localStorage.removeItem('pendingClaimSessionId')
    setUser(null)
    setSessionId('demo')
    sessionIdRef.current = 'demo'
    setPayload(EMPTY_PAYLOAD)
    setPayloadText(JSON.stringify(EMPTY_PAYLOAD, null, 2))
    setVersion(null)
    setScreen('landing')
    setStatus('Signed out. Guest work is not kept.')
  }

  async function handleOpenSavedResume() {
    if (!user?.resumeSessionId) return
    try {
      const data = await getResume(user.resumeSessionId)
      setSessionId(data.sessionId)
      sessionIdRef.current = data.sessionId
      applyPayload(data.payload)
      setVersion(data.version)
      setScreen('workspace')
      setStatus(`Opened resume for ${user.email}`)
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not open your resume')
    }
  }

  const authModal = authOpen ? (
    <AuthModal
      title={authTitle}
      initialMode={authTitle.startsWith('Keep') ? 'signup' : 'login'}
      resetToken={resetToken}
      onClose={() => {
        setAuthOpen(false)
        setResetToken('')
      }}
      onAuthenticated={handleAuthenticated}
      onGoogle={() => {
        // Google sends the browser back to the app; keep this visit's resume to claim.
        const current = sessionIdRef.current
        if (current && current !== 'demo') localStorage.setItem('pendingClaimSessionId', current)
        window.location.assign(GOOGLE_START_URL)
      }}
    />
  ) : null

  if (screen === 'landing') {
    return (
      <LandingScreen
        user={user}
        status={shownStatus}
        onLogout={handleLogout}
        onOpenAuth={() => openAuth('Welcome back')}
        onOpenSaved={handleOpenSavedResume}
        onVoiceStart={() => handleVoiceIntake('talk')}
        onTypeStart={() => handleVoiceIntake('type')}
        onImportPdf={handleImportPdf}
        importing={importing}
        authModal={authModal}
      />
    )
  }

  return (
    <WorkspaceScreen
      user={user}
      payload={payload}
      status={shownStatus}
      sessionId={sessionId}
      payloadText={payloadText}
      version={version}
      busyAction={busyAction}
      contentLocked={contentLocked}
      voiceActive={voiceActive}
      voiceMood={voiceMood}
      voiceCaption={voiceCaption}
      intakeWay={intakeWay}
      onIntakeWayChange={(way) => {
        if (way === 'type') handleStopVoice()
        setIntakeWay(way)
      }}
      transcriptLog={transcriptLog}
      onConfirmBasics={handleConfirmBasics}
      onBasicsDirtyChange={setBasicsDirty}
      onMoveSection={handleMoveSection}
      onMoveItem={handleMoveItem}
      onToggleItem={handleToggleItem}
      onCareerFieldChange={handleCareerField}
      onTemplateChange={handleTemplate}
      onSavePersonalDetails={handleSavePersonalDetails}
      onStartVoice={() => handleStartVoice()}
      onStopVoice={handleStopVoice}
      onSaveToAccount={handleSaveToAccount}
      onDownloadPdf={handleDownloadPdf}
      onLogout={handleLogout}
      onOpenAuth={() => openAuth('Welcome back')}
      onGoHome={() => {
        handleStopVoice()
        setScreen('landing')
      }}
      onSessionIdChange={setSessionId}
      onPayloadTextChange={setPayloadText}
      onLoad={handleLoad}
      onSaveJson={handleSave}
      onPayloadUpdate={handlePayloadUpdate}
      rewrite={rewrite}
      onStatus={setStatus}
      authModal={authModal}
    />
  )
}

export default App
