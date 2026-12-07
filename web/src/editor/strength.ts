import type { ResumePayload } from '../types/resume'
import { activeProjects } from '../types/resume'
import { isHidden } from './blocks'
import { plainText } from './marks'
import { POINT_SECTIONS, pointsKeyId, pointTexts, type PointsKey } from './points'

/**
 * Resume strength: plain rules, checked in the browser as the person types. No AI,
 * nothing leaves the page. Each check is worth points; the score is their sum (100).
 */
export type Check = {
  id: string
  ok: boolean
  title: string
  detail: string
  /** Points this check gives now, and could give. */
  got: number
  max: number
  /** Bullets to highlight on the page ("Show me"). */
  editIds?: string[]
  /** A button that fixes it or takes the person there. */
  action?: 'fit' | 'contact' | 'summary'
}

type Bullet = { text: string; editId: string }

function bullets(payload: ResumePayload): Bullet[] {
  const out: Bullet[] = []
  const drafts = new Map<string, string[]>()
  for (const section of payload.resume.sectionOrder) {
    if (!POINT_SECTIONS.has(section) || isHidden(payload, section)) continue
    const shown = new Set(payload.resume.includedIds[section] ?? [])
    for (const item of payload.inventory.sections[section]?.items ?? []) {
      if (!shown.has(item.id)) continue
      const keys: PointsKey[] = [
        { section, itemId: item.id, projectId: null },
        ...activeProjects(item).map((p) => ({ section, itemId: item.id, projectId: p.id })),
      ]
      for (const key of keys) {
        const fallback = Array.isArray(item.bullets) ? (item.bullets as string[]) : []
        pointTexts(payload, key, drafts, key.projectId ? [] : fallback).forEach((t, index) => {
          const text = plainText(t).trim()
          if (text) out.push({ text, editId: `${pointsKeyId(key)}#${index}` })
        })
      }
    }
  }
  return out
}

export function strength(payload: ResumePayload, pages: number): { score: number; checks: Check[] } {
  const checks: Check[] = []
  const basics = payload.inventory.basics
  const hasLinkedIn = (basics.links ?? []).some((l) => /linkedin/i.test(`${l.label} ${l.url}`))
  const missing = [
    !basics.email && 'email',
    !basics.phone && 'phone',
    !hasLinkedIn && 'LinkedIn',
  ].filter(Boolean) as string[]
  checks.push({
    id: 'contact',
    ok: missing.length === 0,
    title: missing.length ? `Add your ${missing.join(', ')}` : 'Contact details complete',
    detail: missing.length ? 'Recruiters need a quick way to reach you.' : 'Email, phone and LinkedIn are on the page.',
    got: Math.max(0, 15 - 5 * missing.length),
    max: 15,
    action: missing.length ? 'contact' : undefined,
  })

  checks.push({
    id: 'length',
    ok: pages === 1,
    title: pages === 1 ? 'Fits on one page' : `Runs to ${pages} pages`,
    detail:
      pages === 1
        ? 'The length most recruiters expect early in a career.'
        : 'One page is easier to read. Let Design fit it, or hide an older entry.',
    got: pages === 1 ? 15 : pages === 2 ? 8 : 3,
    max: 15,
    action: pages === 1 ? undefined : 'fit',
  })

  const all = bullets(payload)
  const noNumber = all.filter((b) => !/\d/.test(b.text))
  const withNumber = all.length - noNumber.length
  const ratio = all.length ? withNumber / all.length : 0
  checks.push({
    id: 'numbers',
    ok: ratio >= 0.6,
    title: `${withNumber} of ${all.length} bullets show a number`,
    detail:
      ratio >= 0.6
        ? 'Numbers make results easy to believe.'
        : 'A number (users, time saved, size, how often) turns a task into a result. Aim for about 6 in 10.',
    got: Math.round(25 * Math.min(1, ratio / 0.6)),
    max: 25,
    editIds: noNumber.map((b) => b.editId),
  })

  const long = all.filter((b) => b.text.length > 215)
  checks.push({
    id: 'long',
    ok: long.length === 0,
    title: long.length ? `${long.length} bullet${long.length > 1 ? 's' : ''} run past two lines` : 'Every bullet is short enough',
    detail: long.length ? 'Long bullets get skimmed. Split one in two, or cut a clause.' : 'Each bullet fits in about two lines.',
    got: Math.max(0, 15 - 4 * long.length),
    max: 15,
    editIds: long.map((b) => b.editId),
  })

  const openers = new Map<string, Bullet[]>()
  for (const b of all) {
    const word = b.text.split(/\s+/)[0]?.replace(/[^\p{L}-]/gu, '').toLowerCase()
    if (word) openers.set(word, [...(openers.get(word) ?? []), b])
  }
  const [topWord, topList] = [...openers.entries()].sort((a, b) => b[1].length - a[1].length)[0] ?? ['', []]
  const repeated = topList.length > 3
  checks.push({
    id: 'openers',
    ok: !repeated,
    title: repeated ? `“${topWord[0]?.toUpperCase()}${topWord.slice(1)}” starts ${topList.length} bullets` : 'Varied opening words',
    detail: repeated ? 'Vary a few: Led, Cut, Designed, Shipped, Wrote…' : 'No opening word is used more than 3 times.',
    got: Math.max(0, 15 - 3 * Math.max(0, topList.length - 3)),
    max: 15,
    editIds: repeated ? topList.map((b) => b.editId) : [],
  })

  const summaryWords = isHidden(payload, 'summary')
    ? 0
    : plainText(payload.resume.summary ?? '').split(/\s+/).filter(Boolean).length
  const goodSummary = summaryWords >= 20 && summaryWords <= 70
  checks.push({
    id: 'summary',
    ok: goodSummary,
    title: summaryWords ? `Summary is ${summaryWords} words` : 'No summary yet',
    detail: goodSummary
      ? 'Short enough to read in one go.'
      : summaryWords > 70
        ? 'Keep it under 70 words.'
        : 'Two or three lines on what you do best.',
    got: goodSummary ? 15 : summaryWords ? 8 : 0,
    max: 15,
    action: goodSummary ? undefined : 'summary',
  })

  const score = Math.min(100, checks.reduce((sum, c) => sum + c.got, 0))
  // Biggest wins first.
  checks.sort((a, b) => Number(a.ok) - Number(b.ok) || b.max - b.got - (a.max - a.got))
  return { score, checks }
}
