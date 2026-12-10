import { useState } from 'react'
import { track } from '../api/track'
import { caretAtStart, requestFocus, splitAtCaret } from './caret'
import { Editable } from './Editable'
import type { PageEditing } from './editing'
import { escapePlain, htmlToMarks, plainText } from './marks'
import { Marked } from './Marked'
import { Gutter, Sortable, type MenuItem } from './Menu'
import { POINT_SECTIONS, pointsKeyId, pointTexts, type PointsKey } from './points'
import { SortList } from './sort'
import { activeProjects, type ResumeItem, type ResumePayload } from '../types/resume'

function entryLabel(item: ResumeItem): string {
  const name = [item.title, item.name, item.role].find((v) => typeof v === 'string' && v.trim())
  const at = [item.company, item.organization].find((v) => typeof v === 'string' && v.trim())
  return [name, at].filter(Boolean).join(' · ') || 'Untitled entry'
}

/** Every other bullet list on this resume a bullet could move to. */
function moveTargets(payload: ResumePayload, from: PointsKey): Array<{ key: PointsKey; label: string }> {
  const out: Array<{ key: PointsKey; label: string }> = []
  for (const section of payload.resume.sectionOrder) {
    if (!POINT_SECTIONS.has(section)) continue
    const shown = new Set(payload.resume.includedIds[section] ?? [])
    for (const item of payload.inventory.sections[section]?.items ?? []) {
      if (!shown.has(item.id)) continue
      const label = entryLabel(item)
      out.push({ key: { section, itemId: item.id, projectId: null }, label })
      for (const project of activeProjects(item)) {
        out.push({ key: { section, itemId: item.id, projectId: project.id }, label: `${label} › ${project.name}` })
      }
    }
  }
  return out.filter((t) => pointsKeyId(t.key) !== pointsKeyId(from))
}

type Improving = {
  index: number
  /** The text that was sent: options are dropped if the bullet changed since. */
  text: string
  state: 'loading' | 'done' | 'error'
  options: string[]
  message?: string
}

/** The AI's wordings for one bullet, shown under it. Picking one is a normal edit. */
function ImprovePanel({
  improving,
  onPick,
  onRetry,
  onClose,
}: {
  improving: Improving
  onPick: (option: string) => void
  onRetry: () => void
  onClose: () => void
}) {
  return (
    <div className="pe-improve" role="region" aria-label="Better wordings" aria-live="polite">
      {improving.state === 'loading' && <p className="pe-improve-note">Finding better wordings…</p>}
      {improving.state === 'error' && <p className="pe-improve-note is-warn">{improving.message}</p>}
      {improving.state === 'done' && improving.options.length === 0 && (
        <p className="pe-improve-note">
          No safe rewrite found: every option added something your bullet doesn’t say. Yours stays as it is.
        </p>
      )}
      {improving.options.length > 0 && (
        <>
          <p className="pe-improve-note">Pick one to use it. Same facts, nothing added. Undo works as usual.</p>
          <ul>
            {improving.options.map((option) => (
              <li key={option}>
                <button type="button" onClick={() => onPick(option)}>
                  {option}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="pe-improve-actions">
        {improving.state !== 'loading' && (
          <button type="button" className="pe-link-button" onClick={onRetry}>
            Try again
          </button>
        )}
        <button type="button" className="pe-link-button" onClick={onClose}>
          {improving.options.length ? 'Keep mine' : 'Close'}
        </button>
      </div>
    </div>
  )
}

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
  const [improving, setImproving] = useState<Improving | null>(null)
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
  const ids = texts.map((_, index) => `${id}#${index}`)
  const targets = moveTargets(payload, pointsKey)
  const removePoint = async (index: number, forGood: boolean) => {
    const pointId = await editing.pointId(pointsKey, index)
    if (pointId) await editing.act({ type: forGood ? 'delete_point' : 'remove_point', pointId })
  }
  const improve = async (index: number) => {
    const text = plainText(texts[index] ?? '').trim()
    if (!text) return
    setImproving({ index, text, state: 'loading', options: [] })
    try {
      const options = await editing.improvePoint(pointsKey, text)
      if (options.length) track('suggestion_shown', { count: options.length })
      setImproving((now) => (now && now.index === index && now.text === text ? { ...now, state: 'done', options } : now))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not improve this bullet.'
      setImproving((now) => (now && now.index === index ? { ...now, state: 'error', message } : now))
    }
  }
  const menu = (index: number): MenuItem[] => [
    { label: 'Improve with AI', onSelect: () => void improve(index) },
    'sep',
    { label: 'Move up', disabled: index === 0, onSelect: () => editing.movePoint(pointsKey, index, index - 1) },
    {
      label: 'Move down',
      disabled: index >= texts.length - 1,
      onSelect: () => editing.movePoint(pointsKey, index, index + 1),
    },
    ...(targets.length
      ? (['sep', ...targets.map((t) => ({
          label: `Move to ${t.label}`,
          onSelect: () => editing.movePointTo(pointsKey, index, t.key),
        }))] as MenuItem[])
      : []),
    'sep',
    { label: 'Remove from this resume', onSelect: () => void removePoint(index, false) },
    {
      label: 'Delete for good…',
      danger: true,
      confirm: 'Delete this bullet for good? It leaves your master resume too.',
      onSelect: () => void removePoint(index, true),
    },
  ]
  const data = (index: number) => ({
    kind: 'point',
    section: pointsKey.section,
    item: pointsKey.itemId,
    project: pointsKey.projectId ?? '',
    index: String(index),
  })

  return (
    <SortList ids={ids} onMove={(from, to) => editing.movePoint(pointsKey, from, to)}>
    <ul
      className="pe-points"
      onBlur={(event) => {
        // Leaving the list: empty bullets are dropped.
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
        if (texts.some((t) => !t)) save(texts.filter(Boolean))
      }}
    >
      {texts.map((text, index) => (
        <Sortable key={index} id={ids[index]} disabled={!text}>
        {({ setNodeRef, style, handleProps }) => (
        <li ref={setNodeRef} style={style} className="pe-hoverable">
          {text && (
            <Gutter
              className="pe-gutter-point"
              handleProps={handleProps}
              dragLabel="Move bullet"
              menuLabel="More for this bullet"
              menu={menu(index)}
            />
          )}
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
          {improving?.index === index && (
            <ImprovePanel
              improving={improving}
              onPick={(option) => {
                if (plainText(texts[index] ?? '').trim() !== improving.text) {
                  setImproving({ ...improving, state: 'error', options: [], message: 'This bullet changed since. Try again.' })
                  return
                }
                const next = [...texts]
                next[index] = escapePlain(option)
                track('suggestion_kept')
                setImproving(null)
                save(next, true)
              }}
              onRetry={() => void improve(index)}
              onClose={() => setImproving(null)}
            />
          )}
        </li>
        )}
        </Sortable>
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
    </SortList>
  )
}
