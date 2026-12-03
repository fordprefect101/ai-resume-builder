import { htmlToMarks } from './marks'

/** Where the caret should go after the page re-draws (a new or merged bullet). */
let focusRequest: { id: string; at: 'start' | 'end' | number } | null = null

export function requestFocus(id: string, at: 'start' | 'end' | number) {
  focusRequest = { id, at }
}

function placeCaret(el: HTMLElement, at: 'start' | 'end' | number) {
  el.focus()
  const range = document.createRange()
  if (typeof at === 'number') {
    // Walk text nodes to the character offset.
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    let left = at
    let node = walker.nextNode()
    while (node) {
      const len = node.textContent?.length ?? 0
      if (left <= len) {
        range.setStart(node, left)
        break
      }
      left -= len
      node = walker.nextNode()
    }
    if (!node) range.selectNodeContents(el)
    range.collapse(!node ? false : true)
  } else {
    range.selectNodeContents(el)
    range.collapse(at === 'start')
  }
  const sel = window.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(range)
}

/** Marked text before and after the caret, for splitting a bullet with Enter. */
export function splitAtCaret(el: HTMLElement): [string, string] {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return [htmlToMarks(el), '']
  const caret = sel.getRangeAt(0)
  const before = document.createRange()
  before.selectNodeContents(el)
  before.setEnd(caret.startContainer, caret.startOffset)
  const after = document.createRange()
  after.selectNodeContents(el)
  after.setStart(caret.endContainer, caret.endOffset)
  const wrap = (range: Range) => {
    const div = document.createElement('div')
    div.appendChild(range.cloneContents())
    return htmlToMarks(div)
  }
  return [wrap(before), wrap(after)]
}

export function caretAtStart(el: HTMLElement): boolean {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false
  const range = document.createRange()
  range.selectNodeContents(el)
  range.setEnd(sel.getRangeAt(0).startContainer, sel.getRangeAt(0).startOffset)
  return range.toString().length === 0
}

/** Called by each editable box after drawing: takes the caret if it was asked for. */
export function takeFocusRequest(id: string, el: HTMLElement) {
  if (focusRequest?.id !== id) return
  const at = focusRequest.at
  focusRequest = null
  placeCaret(el, at)
}
