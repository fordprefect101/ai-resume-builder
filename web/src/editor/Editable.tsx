import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { takeFocusRequest } from './caret'
import { htmlToMarks, marksToHtml } from './marks'

type Props = {
  /** Marked text when `rich`, plain text otherwise. */
  value: string
  rich?: boolean
  editId: string
  label: string
  placeholder?: string
  className?: string
  /** Extra data-* attributes the floating toolbar reads. */
  data?: Record<string, string>
  disabled?: boolean
  onChange: (value: string) => void
  onKeyDown?: (event: KeyboardEvent<HTMLSpanElement>, el: HTMLSpanElement) => void
  /** Pasted text with several lines (bullets only). */
  onPasteLines?: (lines: string[], el: HTMLSpanElement) => void
}

/**
 * Text typed straight onto the resume page. React draws the element once; while
 * the person types, the browser owns its contents and React only refreshes it
 * when the saved value changes and the element is not being edited.
 */
export function Editable({
  value,
  rich = false,
  editId,
  label,
  placeholder,
  className,
  data,
  disabled,
  onChange,
  onKeyDown,
  onPasteLines,
}: Props) {
  const ref = useRef<HTMLSpanElement>(null)
  const last = useRef<string | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (document.activeElement !== el && last.current !== value) {
      if (rich) el.innerHTML = marksToHtml(value)
      else el.textContent = value
      last.current = value
    }
    takeFocusRequest(editId, el)
  })

  const read = (el: HTMLElement) =>
    rich ? htmlToMarks(el) : (el.textContent ?? '').replace(/\s+/g, ' ').trim()

  const dataAttrs = Object.fromEntries(
    Object.entries(data ?? {}).map(([k, v]) => [`data-${k}`, v])
  )

  return (
    <span
      ref={ref}
      className={`pe-editable${value ? '' : ' is-empty'}${className ? ` ${className}` : ''}`}
      contentEditable={!disabled}
      suppressContentEditableWarning
      role="textbox"
      aria-label={label}
      aria-multiline={false}
      spellCheck
      data-edit-id={editId}
      data-rich={rich ? 'true' : 'false'}
      data-placeholder={placeholder ?? label}
      {...dataAttrs}
      onInput={(event) => {
        const el = event.currentTarget
        const next = read(el)
        el.classList.toggle('is-empty', !el.textContent)
        last.current = next
        onChange(next)
      }}
      onBlur={(event) => {
        // Show the saved form again (e.g. a link that was not allowed).
        const el = event.currentTarget
        if (read(el) !== value && last.current === value) {
          if (rich) el.innerHTML = marksToHtml(value)
          else el.textContent = value
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !onKeyDown) {
          event.preventDefault()
          return
        }
        onKeyDown?.(event, event.currentTarget)
      }}
      onPaste={(event) => {
        event.preventDefault()
        const textData = event.clipboardData.getData('text/plain')
        const lines = textData
          .split(/\r?\n/)
          .map((line) => line.replace(/^\s*(?:[-*•▪◦·]|\d+[.)])\s+/, '').trim())
          .filter(Boolean)
        if (lines.length > 1 && onPasteLines) {
          onPasteLines(lines, event.currentTarget)
          return
        }
        document.execCommand('insertText', false, lines.join(' ') || textData.trim())
      }}
    />
  )
}
