import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { PaperPlaneRight } from '@phosphor-icons/react'
import { chatResume } from '../../api/resumeApi'

type Props = {
  sessionId: string
  disabled: boolean
  onPayload: (payload: unknown, version: number) => void
  onStatus: (msg: string) => void
}

type Turn = { who: 'ai' | 'me'; text: string }

const OPENER = 'Tell me about your skills: the tools, languages or kinds of work you are good at.'

/**
 * The typed version of "Talk it through": the same interview, as a chat.
 * The server keeps no chat history, so each answer carries the question it answers.
 */
export function TypeIntake({ sessionId, disabled, onPayload, onStatus }: Props) {
  const [turns, setTurns] = useState<Turn[]>([{ who: 'ai', text: OPENER }])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const listRef = useRef<HTMLOListElement>(null)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [turns, busy])

  async function send() {
    const answer = text.trim()
    if (!answer || busy || disabled) return
    const lastQuestion = [...turns].reverse().find((t) => t.who === 'ai')?.text
    setTurns((prev) => [...prev, { who: 'me', text: answer }])
    setText('')
    setBusy(true)
    try {
      const message = lastQuestion ? `You asked: "${lastQuestion}"\nMy answer: ${answer}` : answer
      const res = await chatResume(sessionId, message)
      onPayload(res.payload, res.version)
      const done = (res.payload as { intake?: { status?: string } })?.intake?.status === 'complete'
      const reply = done
        ? 'All done. Your resume is ready. To change anything later, use the bar under the page.'
        : res.assistantMessage || 'Got it. Anything else?'
      setTurns((prev) => [...prev, { who: 'ai', text: reply }])
      onStatus(done ? 'Your resume is ready' : 'Got it, your resume updated')
    } catch (err) {
      setTurns((prev) => [
        ...prev,
        { who: 'ai', text: err instanceof Error ? err.message : 'That did not go through. Try again.' },
      ])
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pe-type">
      <ol className="pe-type-list" ref={listRef} aria-live="polite">
        <AnimatePresence initial={false}>
          {turns.map((turn, index) => (
            <motion.li
              key={index}
              className={turn.who === 'me' ? 'pe-type-me' : 'pe-type-ai'}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
            >
              {turn.text}
            </motion.li>
          ))}
          {busy && (
            <motion.li key="busy" className="pe-type-ai pe-type-dots" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <span />
              <span />
              <span />
            </motion.li>
          )}
        </AnimatePresence>
      </ol>
      <form
        className="pe-type-line"
        onSubmit={(event) => {
          event.preventDefault()
          void send()
        }}
      >
        <textarea
          value={text}
          rows={2}
          disabled={disabled}
          aria-label="Type your answer"
          placeholder={disabled ? 'Confirm your details first' : 'Type your answer…'}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              void send()
            }
          }}
        />
        <button type="submit" className="pe-key pe-icon" aria-label="Send" disabled={disabled || busy || !text.trim()}>
          <PaperPlaneRight size={16} weight="bold" />
        </button>
      </form>
    </div>
  )
}
