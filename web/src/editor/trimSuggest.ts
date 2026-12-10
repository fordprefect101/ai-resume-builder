import type { DerivedClaim, ResumePayload } from '../types/resume'
import { POINT_SECTIONS } from './points'

/**
 * When a resume can't fit one page even at the smallest readable size, which bullets
 * matter least? Plain code, no AI: a bullet ranks low when it matches none of the job's
 * requirements (tailored resumes only), repeats another bullet, sits in an older entry,
 * or comes late in its list. An entry's only bullet is never suggested.
 */

export type TrimReason = 'off_job' | 'repeats' | 'older' | 'late'
export type TrimSuggestion = { point: DerivedClaim; reason: TrimReason; score: number }

const STOP = new Set(
  ('the and for with that this from into over under using used use our their your you are was were has have had ' +
    'will can able work worked working team teams across within more than other also such who what when where ' +
    'which while about per via its all any both each new years year experience strong good great knowledge ' +
    'skills skill understanding ability etc including include includes based role must plus')
    .split(' ')
)

export function words(text: string): Set<string> {
  const plain = text.replace(/[*_+`]/g, ' ').toLowerCase()
  return new Set((plain.match(/[a-z0-9][a-z0-9+#.]*[a-z0-9+#]|[a-z]/g) ?? []).filter((w) => w.length > 2 && !STOP.has(w)))
}

function overlap(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0
  let shared = 0
  for (const w of a) if (b.has(w)) shared += 1
  return shared / Math.min(a.size, b.size)
}

/** The job's requirement words, when this resume was tailored to a job. */
export function jobWords(payload: ResumePayload): Set<string> | null {
  const analysis = (payload.resume.targetJob as { analysis?: { requirements?: Array<{ text?: string }> } } | undefined)
    ?.analysis
  const texts = (analysis?.requirements ?? []).map((r) => r.text ?? '').filter(Boolean)
  if (!texts.length) return null
  return words(texts.join(' '))
}

/** Bullets on the page now, with where they sit. */
function pagePoints(payload: ResumePayload) {
  const out: Array<{ point: DerivedClaim; entryRank: number; entries: number; index: number; siblings: number }> = []
  const order = payload.resume.sectionOrder.filter((s) => POINT_SECTIONS.has(s))
  for (const section of order) {
    const ids = payload.resume.includedIds[section] ?? []
    ids.forEach((itemId, entryRank) => {
      const groups = new Map<string, DerivedClaim[]>()
      for (const claim of payload.claims ?? []) {
        if (claim.section !== section || claim.itemId !== itemId || claim.onResume === false) continue
        const key = claim.projectId ?? ''
        groups.set(key, [...(groups.get(key) ?? []), claim])
      }
      for (const list of groups.values()) {
        list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        list.forEach((point, index) =>
          out.push({ point, entryRank, entries: ids.length, index, siblings: list.length })
        )
      }
    })
  }
  return out
}

export function trimSuggestions(payload: ResumePayload, limit = 3): TrimSuggestion[] {
  const points = pagePoints(payload)
  const job = jobWords(payload)
  const bags = points.map((p) => words(p.point.content))
  const scored = points.flatMap((p, i) => {
    if (p.siblings <= 1 || !bags[i].size) return []
    // 0..1 each; higher means more worth keeping.
    const relevance = job ? Math.min(1, [...bags[i]].filter((w) => job.has(w)).length / 3) : 0.5
    const repeats = Math.max(0, ...bags.map((other, j) => (j === i ? 0 : overlap(bags[i], other))))
    const recent = p.entries > 1 ? 1 - p.entryRank / (p.entries - 1) : 1
    const early = 1 - p.index / (p.siblings - 1)
    const score = (job ? 2.2 : 0) * relevance + 1 * recent + 0.6 * early - 1.4 * repeats
    const reason: TrimReason =
      job && relevance === 0 ? 'off_job' : repeats >= 0.6 ? 'repeats' : recent < 0.5 ? 'older' : 'late'
    return [{ point: p.point, reason, score }]
  })
  return scored.sort((a, b) => a.score - b.score).slice(0, limit)
}

export const TRIM_REASON: Record<TrimReason, string> = {
  off_job: 'Matches none of this job’s requirements',
  repeats: 'Says much the same as another point',
  older: 'From an older entry',
  late: 'Last in its list of points',
}
