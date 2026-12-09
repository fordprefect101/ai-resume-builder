import { useEffect, useRef } from 'react'

/**
 * After the resume changes, briefly light up the lines on the page whose text changed,
 * so a change from ⌘K, undo, history or your AI is easy to spot. Lines you are typing in
 * are left alone. Reads the page's [data-edit-id] elements; nothing is saved.
 */
export function useChangedLines(version: unknown) {
  const before = useRef<Map<string, string> | null>(null)

  useEffect(() => {
    const now = new Map<string, string>()
    document.querySelectorAll<HTMLElement>('.pe-stage [data-edit-id]').forEach((el) => {
      now.set(el.dataset.editId!, el.textContent ?? '')
    })
    const last = before.current
    before.current = now
    if (!last || last.size === 0) return

    const typing = document.activeElement
    const changed: HTMLElement[] = []
    now.forEach((text, id) => {
      if (last.get(id) === text) return
      const el = document.querySelector<HTMLElement>(`.pe-stage [data-edit-id="${CSS.escape(id)}"]`)
      if (el && !(typing && el.contains(typing))) changed.push(el)
    })
    // A big swap (another resume, a new look) is not "a few lines changed".
    if (changed.length === 0 || changed.length > 12) return
    changed.forEach((el) => {
      el.classList.remove('pe-changed')
      void el.offsetWidth // restart the animation
      el.classList.add('pe-changed')
    })
    const timer = window.setTimeout(() => changed.forEach((el) => el.classList.remove('pe-changed')), 1800)
    return () => window.clearTimeout(timer)
  }, [version])
}
