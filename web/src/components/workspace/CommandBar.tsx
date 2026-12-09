import { useEffect, useRef, useState } from 'react'
import { mutateResume } from '../../api/resumeApi'

type Props = {
  sessionId: string
  disabled: boolean
  onPayload: (payload: unknown, version: number) => void
  onStatus: (msg: string) => void
}

const EXAMPLES = ['Add Redis to my ChaiShots project', 'Move AWS above Docker in skills', 'Make my summary two lines']

/**
 * "Ask for a change" in plain words, as a terminal line under the page. ⌘K (or Ctrl+K)
 * focuses it from anywhere in the editor. The reply shows above the line until the
 * next change.
 */
export function CommandBar({ sessionId, disabled, onPayload, onStatus }: Props) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [reply, setReply] = useState<string | null>(null)
  const [focused, setFocused] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        input.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  async function send(value = text) {
    const ask = value.trim()
    if (!ask || disabled || busy) return
    setBusy(true)
    setReply(null)
    try {
      const res = await mutateResume(sessionId, ask)
      if (res.payload && res.mutated) onPayload(res.payload, res.version)
      setReply(
        res.clarification ||
          (res.diff?.length ? res.diff.map((d) => `· ${d}`).join('\n') : 'Nothing changed. Try saying it another way.')
      )
      setText('')
      onStatus(res.mutated ? 'Changed. Undo brings it back.' : 'Needs a bit more detail')
    } catch (err) {
      setReply(err instanceof Error ? err.message : 'That change did not work')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pe-cmd" data-open={focused || Boolean(reply) ? 'true' : undefined}>
      {(reply || (focused && !text)) && (
        <div className="pe-cmd-panel">
          {reply ? (
            <>
              <pre>{reply}</pre>
              <button type="button" className="pe-cmd-close" onClick={() => setReply(null)} aria-label="Close">
                ×
              </button>
            </>
          ) : (
            EXAMPLES.map((example, index) => (
              <button
                key={example}
                type="button"
                className="pe-cmd-example"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => void send(example)}
              >
                <span>{String(index + 1).padStart(2, '0')}</span>
                {example}
              </button>
            ))
          )}
        </div>
      )}
      <form
        className="pe-cmd-line"
        onSubmit={(event) => {
          event.preventDefault()
          void send()
        }}
      >
        <span className="pe-cmd-prompt" aria-hidden="true">
          {busy ? '…' : '›'}
        </span>
        <input
          ref={input}
          value={text}
          disabled={disabled || busy}
          aria-label="Ask for a change in plain words"
          placeholder={busy ? 'Making the change…' : 'Ask for a change, like “add Mixpanel to my last job”'}
          onChange={(event) => setText(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        <kbd>⌘K</kbd>
      </form>
    </div>
  )
}
