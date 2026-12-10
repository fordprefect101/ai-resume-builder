const API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8081'

export type EventName = 'visit' | 'resume_started' | 'suggestion_shown' | 'suggestion_kept' | 'pdf_download'

/** A random id for this browser, made up here. It is not tied to the person's name or email. */
function visitorId(): string | null {
  try {
    let id = localStorage.getItem('rb_visitor')
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem('rb_visitor', id)
    }
    return id
  } catch {
    return null
  }
}

/**
 * Counts one thing that happened, on our own server. Never holds resume text. Sends in the
 * background, skips browsers with "Do Not Track" on, and never throws.
 */
let visitSent = false

export function track(name: EventName, props?: Record<string, string | number>) {
  try {
    if (navigator.doNotTrack === '1') return
    // One visit per page load, even when React runs start-up effects twice in development.
    if (name === 'visit') {
      if (visitSent) return
      visitSent = true
    }
    const visitor = visitorId()
    if (!visitor) return
    void fetch(`${API_BASE}/events`, {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitor, name, props }),
    }).catch(() => undefined)
  } catch {
    // Tracking must never get in the way.
  }
}
