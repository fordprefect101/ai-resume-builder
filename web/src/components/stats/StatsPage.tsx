import { useEffect, useState } from 'react'
import './stats.css'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8081'

type Row = { label: string; [k: string]: string | number }
type Stats = {
  days: number
  app: {
    visitors: number
    started: number
    startedBy: { label: string; count: number }[]
    minutesToStart: number | null
    suggestionsShown: number
    suggestionsKept: number
    pdfDownloads: number
    pdfPeople: number
    nextDayCohort: number
    nextDayReturned: number
  }
  portfolio: {
    visitors: number
    views: number
    clickers: number
    from: Row[]
    pages: Row[]
    clicks: Row[]
  }
  daily: { day: string; app: number; portfolio: number }[]
}

const NAMES: Record<string, string> = {
  linkedin: 'LinkedIn', github: 'GitHub', google: 'Google', direct: 'Typed in or bookmark', x: 'X',
  resume_app: 'Resume app', other: 'Other sites', app_store: 'App Store', google_play: 'Google Play',
  resume_live: 'Live resume app', github_code: 'Code on GitHub', github_profile: 'GitHub profile', email: 'Email',
  home: 'Home', resume: 'Resume Builder', audiotour: 'Audiotour', music: 'Music Transcription', mysdun: 'MysDun Team',
  talk: 'Voice', type: 'Typing', pdf: 'PDF upload',
}
const nameOf = (label: string) => NAMES[label] ?? label.replace(/_/g, ' ')
const pct = (part: number, whole: number) => (whole ? `${Math.round((100 * part) / whole)}%` : '–')

/** Every day in the range, oldest first, with zeros where nobody came. */
function fillDays(daily: Stats['daily'], days: number) {
  const byDay = new Map(daily.map((d) => [d.day, d]))
  const out: Stats['daily'] = []
  const today = new Date()
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i))
    const key = d.toISOString().slice(0, 10)
    out.push(byDay.get(key) ?? { day: key, app: 0, portfolio: 0 })
  }
  return out
}

const shortDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })

function DailyBars({ rows, field, title }: { rows: Stats['daily']; field: 'app' | 'portfolio'; title: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...rows.map((r) => r[field]))
  const W = 640
  const H = 120
  const slot = W / rows.length
  const bar = Math.max(2, slot - 2)
  const shown = hover === null ? null : rows[hover]
  return (
    <figure className="st-chart">
      <figcaption>
        <span>{title}</span>
        <span className="st-chart-read">
          {shown ? `${shortDay(shown.day)}: ${shown[field]} ${shown[field] === 1 ? 'visitor' : 'visitors'}` : `Busiest day: ${max === 1 && rows.every((r) => !r[field]) ? 0 : max}`}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${title}, visitors per day`} onMouseLeave={() => setHover(null)}>
        <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} className="st-axis" vectorEffect="non-scaling-stroke" />
        {rows.map((r, i) => {
          const h = r[field] ? Math.max(3, (r[field] / max) * (H - 8)) : 0
          return (
            <g key={r.day} onMouseEnter={() => setHover(i)}>
              <rect x={i * slot} y={0} width={slot} height={H} fill="transparent" />
              {h > 0 && (
                <rect
                  className={hover === i ? 'st-bar is-hot' : 'st-bar'}
                  x={i * slot + (slot - bar) / 2}
                  y={H - h}
                  width={bar}
                  height={h}
                />
              )}
            </g>
          )
        })}
      </svg>
      <div className="st-ticks" aria-hidden="true">
        <span>{shortDay(rows[0].day)}</span>
        <span>Today</span>
      </div>
    </figure>
  )
}

function BarList({ title, rows, value, unit }: { title: string; rows: Row[]; value: string; unit: string }) {
  const max = Math.max(1, ...rows.map((r) => Number(r[value])))
  return (
    <section className="st-card">
      <h2>{title}</h2>
      {rows.length === 0 ? (
        <p className="st-empty">Nothing yet.</p>
      ) : (
        <ul className="st-list">
          {rows.map((r) => (
            <li key={r.label}>
              <span className="st-list-name">{nameOf(r.label)}</span>
              <span className="st-list-value">
                {r[value]} <small>{unit}</small>
              </span>
              <span className="st-list-track" aria-hidden="true">
                <span style={{ width: `${(Number(r[value]) / max) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Tile({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="st-tile">
      <span>{label}</span>
      <strong>{value}</strong>
      {note && <small>{note}</small>}
    </div>
  )
}

/** Private visitor dashboard at /#stats. The server only answers for the owner's account. */
export default function StatsPage() {
  const [days, setDays] = useState(30)
  const [data, setData] = useState<Stats | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'private' | 'error'>('loading')

  useEffect(() => {
    let live = true
    fetch(`${API_BASE}/admin/stats?days=${days}`, { credentials: 'include' })
      .then(async (res) => {
        if (!live) return
        if (res.status === 404 || res.status === 401) return setState('private')
        if (!res.ok) return setState('error')
        setData(await res.json())
        setState('ok')
      })
      .catch(() => live && setState('error'))
    return () => {
      live = false
    }
  }, [days])

  if (state !== 'ok' || !data) {
    return (
      <main className="st-page st-center">
        {state === 'loading' && <p>Loading…</p>}
        {state === 'private' && (
          <p>
            This page is private. <a href="/">Log in</a> with the owner’s account, then come back to this address.
          </p>
        )}
        {state === 'error' && <p>Could not load the numbers. Try again in a minute.</p>}
      </main>
    )
  }

  const { app, portfolio } = data
  const rows = fillDays(data.daily, Math.min(days, 90))
  return (
    <main className="st-page">
      <header className="st-head">
        <div>
          <p className="st-eyebrow">Private · only you can see this</p>
          <h1>Visitors</h1>
        </div>
        <div className="st-range" role="group" aria-label="Time range">
          {[7, 30, 90].map((d) => (
            <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>
              {d} days
            </button>
          ))}
        </div>
      </header>

      <h2 className="st-site">ranaparth.in <small>portfolio</small></h2>
      <div className="st-tiles">
        <Tile label="Visitors" value={portfolio.visitors} />
        <Tile label="Page views" value={portfolio.views} />
        <Tile
          label="Clicked a link"
          value={pct(portfolio.clickers, portfolio.visitors)}
          note={`${portfolio.clickers} of ${portfolio.visitors} visitors`}
        />
      </div>
      <DailyBars rows={rows} field="portfolio" title="Portfolio visitors per day" />
      <div className="st-grid">
        <BarList title="Where they came from" rows={portfolio.from} value="people" unit="people" />
        <BarList title="Pages read" rows={portfolio.pages} value="people" unit="people" />
        <BarList title="Links clicked" rows={portfolio.clicks} value="people" unit="people" />
      </div>

      <h2 className="st-site">resume.ranaparth.in <small>resume builder</small></h2>
      <div className="st-tiles">
        <Tile label="Visitors" value={app.visitors} />
        <Tile label="Started a resume" value={app.started} note={`${pct(app.started, app.visitors)} of visitors`} />
        <Tile label="Downloaded a PDF" value={app.pdfPeople} note={`${pct(app.pdfPeople, app.started)} of starters`} />
        <Tile label="Came back next day" value={pct(app.nextDayReturned, app.nextDayCohort)} note={`${app.nextDayReturned} of ${app.nextDayCohort}`} />
      </div>
      <DailyBars rows={rows} field="app" title="Resume builder visitors per day" />
      <div className="st-grid">
        <BarList
          title="How they started"
          rows={app.startedBy.map((s) => ({ label: s.label, count: s.count }))}
          value="count"
          unit="resumes"
        />
        <section className="st-card">
          <h2>AI suggestions</h2>
          <p className="st-big">
            {app.suggestionsKept} <small>kept of {app.suggestionsShown} shown ({pct(app.suggestionsKept, app.suggestionsShown)})</small>
          </p>
          <p className="st-empty">
            Time from first visit to a started resume:{' '}
            {app.minutesToStart === null ? '–' : `${app.minutesToStart} min (median)`}
          </p>
        </section>
      </div>
      <p className="st-foot">
        Counts browsers, not people: a new device or cleared browser counts again, and Do Not Track sends nothing. Days are UTC.
      </p>
    </main>
  )
}
