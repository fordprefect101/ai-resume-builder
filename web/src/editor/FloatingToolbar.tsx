import { useEffect, useRef, useState, type RefObject } from 'react'
import { safeUrl } from './marks'
import type { PageEditor } from './usePageEditing'

type Target = {
  el: HTMLElement
  rich: boolean
  point: { section: string; itemId: string; projectId: string | null; index: number } | null
  entry: { section: string; itemId: string } | null
}

function readTarget(el: HTMLElement): Target {
  const article = el.closest<HTMLElement>('[data-pe-item]')
  const isPoint = el.dataset.kind === 'point'
  return {
    el,
    rich: el.dataset.rich === 'true',
    point: isPoint
      ? {
          section: el.dataset.section ?? '',
          itemId: el.dataset.item ?? '',
          projectId: el.dataset.project || null,
          index: Number(el.dataset.index ?? 0),
        }
      : null,
    entry: article
      ? { section: article.dataset.peSection ?? '', itemId: article.dataset.peItem ?? '' }
      : null,
  }
}

type Props = {
  pageRef: RefObject<HTMLElement | null>
  editor: PageEditor
}

/**
 * The small bar above the line being edited: formatting, moving the entry, and
 * the two ways to take something off: "Remove from this resume" (kept in the
 * master resume, can be added back) and "Delete for good" (asks first).
 * Buttons keep the caret where it is (mousedown is cancelled).
 */
export function FloatingToolbar({ pageRef, editor }: Props) {
  const [target, setTarget] = useState<Target | null>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [mode, setMode] = useState<'tools' | 'link' | 'confirm-point' | 'confirm-entry'>('tools')
  const [linkUrl, setLinkUrl] = useState('https://')
  const [linkError, setLinkError] = useState('')
  const savedRange = useRef<Range | null>(null)
  const barRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const page = pageRef.current
    if (!page) return
    const onFocusIn = (event: FocusEvent) => {
      const el = (event.target as HTMLElement).closest<HTMLElement>('[data-edit-id]')
      if (!el) return
      setTarget(readTarget(el))
      setRect(el.getBoundingClientRect())
      setMode('tools')
      setLinkError('')
    }
    const onFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget as Node | null
      if (next && (page.contains(next) || barRef.current?.contains(next))) return
      setTarget(null)
    }
    const reposition = () => {
      setTarget((current) => {
        if (current) setRect(current.el.getBoundingClientRect())
        return current
      })
    }
    page.addEventListener('focusin', onFocusIn)
    page.addEventListener('focusout', onFocusOut)
    window.addEventListener('scroll', reposition, true)
    window.addEventListener('resize', reposition)
    document.addEventListener('selectionchange', reposition)
    return () => {
      page.removeEventListener('focusin', onFocusIn)
      page.removeEventListener('focusout', onFocusOut)
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', reposition)
      document.removeEventListener('selectionchange', reposition)
    }
  }, [pageRef])

  if (!target || !rect || !target.el.isConnected) return null

  const keep = (event: React.MouseEvent) => event.preventDefault()
  const format = (command: 'bold' | 'italic' | 'underline') => {
    document.execCommand(command)
  }
  const close = () => {
    target.el.blur()
    setTarget(null)
  }

  const removePoint = async (forGood: boolean) => {
    const p = target.point
    if (!p) return
    const id = await editor.pointAt(p, p.index)
    close()
    if (id) await editor.act({ type: forGood ? 'delete_point' : 'remove_point', pointId: id })
  }
  const removeEntry = async (forGood: boolean) => {
    const e = target.entry
    if (!e) return
    close()
    await editor.act({ type: forGood ? 'delete_item' : 'remove_item', section: e.section, itemId: e.itemId })
  }

  const top = Math.max(8, rect.top - 44)
  const left = Math.min(Math.max(8, rect.left), window.innerWidth - 8 - 420)

  return (
    <div
      ref={barRef}
      className="pe-toolbar"
      role="toolbar"
      aria-label="Edit this line"
      style={{ top, left }}
      onMouseDown={(event) => {
        if (!(event.target instanceof HTMLInputElement)) keep(event)
      }}
    >
      {mode === 'tools' && (
        <>
          {target.rich && (
            <div className="pe-tool-group">
              <button type="button" title="Bold (⌘B)" onClick={() => format('bold')}>
                <b>B</b>
              </button>
              <button type="button" title="Italic (⌘I)" onClick={() => format('italic')}>
                <i>I</i>
              </button>
              <button type="button" title="Underline (⌘U)" onClick={() => format('underline')}>
                <u>U</u>
              </button>
              <button
                type="button"
                title="Add a link"
                onClick={() => {
                  const sel = window.getSelection()
                  savedRange.current = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null
                  setMode('link')
                }}
              >
                Link
              </button>
            </div>
          )}
          {target.entry && (
            <div className="pe-tool-group">
              <button
                type="button"
                title="Move this entry up"
                onClick={() => editor.moveItem(target.entry!.section, target.entry!.itemId, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                title="Move this entry down"
                onClick={() => editor.moveItem(target.entry!.section, target.entry!.itemId, 1)}
              >
                ↓
              </button>
            </div>
          )}
          {(target.point || target.entry) && (
            <div className="pe-tool-group">
              {target.point && (
                <button
                  type="button"
                  title="Kept in your master resume; add it back any time"
                  onClick={() => void removePoint(false)}
                >
                  Remove bullet
                </button>
              )}
              {target.entry && (
                <button
                  type="button"
                  title="Kept in your master resume; add it back any time"
                  onClick={() => void removeEntry(false)}
                >
                  Remove entry
                </button>
              )}
              <button
                type="button"
                className="pe-danger"
                onClick={() => setMode(target.point ? 'confirm-point' : 'confirm-entry')}
              >
                Delete…
              </button>
            </div>
          )}
        </>
      )}

      {mode === 'link' && (
        <form
          className="pe-tool-group"
          onSubmit={(event) => {
            event.preventDefault()
            const url = linkUrl.trim()
            if (!safeUrl(url)) {
              setLinkError('Use a full address starting with https://')
              return
            }
            target.el.focus()
            const sel = window.getSelection()
            if (savedRange.current && sel) {
              sel.removeAllRanges()
              sel.addRange(savedRange.current)
            }
            if (sel && !sel.isCollapsed) document.execCommand('createLink', false, url)
            else {
              const a = document.createElement('a')
              a.href = url
              a.textContent = url.replace(/^https?:\/\//, '')
              document.execCommand('insertHTML', false, a.outerHTML)
            }
            setMode('tools')
            setLinkUrl('https://')
            setLinkError('')
          }}
        >
          <input
            autoFocus
            aria-label="Link address"
            value={linkUrl}
            onChange={(event) => setLinkUrl(event.target.value)}
          />
          <button type="submit">Add link</button>
          <button type="button" onClick={() => setMode('tools')}>
            Cancel
          </button>
          {linkError && <span className="pe-tool-error">{linkError}</span>}
        </form>
      )}

      {(mode === 'confirm-point' || mode === 'confirm-entry') && (
        <div className="pe-tool-group pe-confirm">
          <span>
            {mode === 'confirm-point'
              ? 'Delete this bullet for good? It leaves your master resume too.'
              : 'Delete this whole entry for good? It leaves your master resume too.'}
          </span>
          {mode === 'confirm-point' && target.entry && (
            <button type="button" onClick={() => setMode('confirm-entry')}>
              The whole entry
            </button>
          )}
          <button
            type="button"
            className="pe-danger"
            onClick={() =>
              void (mode === 'confirm-point' ? removePoint(true) : removeEntry(true))
            }
          >
            Delete for good
          </button>
          <button type="button" onClick={() => setMode('tools')}>
            Cancel
          </button>
        </div>
      )}
    </div>
  )
}
