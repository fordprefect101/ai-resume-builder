import { caretAtStart, requestFocus, splitAtCaret } from './caret'
import { Editable } from './Editable'
import type { PageEditing } from './editing'
import { escapePlain, htmlToMarks, plainText } from './marks'
import { Marked } from './Marked'
import { pointsKeyId, pointTexts, type PointsKey } from './points'
import type { ResumePayload } from '../types/resume'

type Props = {
  payload: ResumePayload
  pointsKey: PointsKey
  /** The entry's bullets copy, used when the payload has no points for it. */
  fallback: string[]
  editing?: PageEditing
}

/**
 * An entry's bullets. Read-only it draws the saved points (with their formatting);
 * editable, each bullet is typed on the page: Enter splits, Backspace at the start
 * joins with the bullet above, pasting several lines makes several bullets.
 * Keys are positions, not ids: a point's id changes when its text does, and the
 * bullet being typed in must not be redrawn.
 */
export function PointList({ payload, pointsKey, fallback, editing }: Props) {
  const texts = pointTexts(payload, pointsKey, editing?.drafts ?? new Map(), fallback)
  if (!editing) {
    if (texts.length === 0) return null
    return (
      <ul>
        {texts.map((text, index) => (
          <li key={index}>
            <Marked text={text} />
          </li>
        ))}
      </ul>
    )
  }

  const id = pointsKeyId(pointsKey)
  const save = (next: string[], now = false) => editing.setPoints(pointsKey, next, now)
  const data = (index: number) => ({
    kind: 'point',
    section: pointsKey.section,
    item: pointsKey.itemId,
    project: pointsKey.projectId ?? '',
    index: String(index),
  })

  return (
    <ul
      className="pe-points"
      onBlur={(event) => {
        // Leaving the list: empty bullets are dropped.
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
        if (texts.some((t) => !t)) save(texts.filter(Boolean))
      }}
    >
      {texts.map((text, index) => (
        <li key={index}>
          <Editable
            rich
            value={text}
            editId={`${id}#${index}`}
            label={`Bullet ${index + 1}`}
            placeholder="What you did, and what changed because of it"
            data={data(index)}
            onChange={(value) => {
              const next = [...texts]
              next[index] = value
              save(next)
            }}
            onKeyDown={(event, el) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                const [before, after] = splitAtCaret(el)
                const next = [...texts]
                next.splice(index, 1, before, after)
                requestFocus(`${id}#${index + 1}`, 'start')
                save(next, true)
                return
              }
              if (event.key === 'Enter') {
                event.preventDefault()
                return
              }
              if (event.key === 'Backspace' && index > 0 && caretAtStart(el)) {
                event.preventDefault()
                const current = htmlToMarks(el)
                const previous = texts[index - 1]
                const joiner = previous && current ? ' ' : ''
                const next = [...texts]
                next.splice(index - 1, 2, previous + joiner + current)
                requestFocus(`${id}#${index - 1}`, plainText(previous).length + joiner.length)
                save(next, true)
              }
            }}
            onPasteLines={(lines, el) => {
              // A pasted list becomes its own bullets: after the text before the
              // caret, and before the text after it (each kept as a bullet).
              const [before, after] = splitAtCaret(el)
              const added = [
                ...(before ? [before] : []),
                ...lines.map(escapePlain),
                ...(after ? [after] : []),
              ]
              const next = [...texts]
              next.splice(index, 1, ...added)
              const last = index + (before ? 1 : 0) + lines.length - 1
              requestFocus(`${id}#${last}`, 'end')
              save(next, true)
            }}
          />
        </li>
      ))}
      <li className="pe-add-point" aria-hidden={texts.length > 0 ? undefined : false}>
        <button
          type="button"
          className="pe-add-point-button"
          onClick={() => {
            requestFocus(`${id}#${texts.length}`, 'start')
            save([...texts, ''])
          }}
        >
          + Add a bullet
        </button>
      </li>
    </ul>
  )
}
