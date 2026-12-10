import type { ResumePayload } from '../types/resume'

/**
 * "Can hiring software read it?" Applicant tracking systems (ATS) read a PDF's text, not
 * its look. The PDF is printed from this page, so these checks read the page's own text.
 * Close to what the software sees, not identical: the browser decides the final PDF.
 */
export type AtsCheck = { id: string; ok: boolean; title: string; detail: string }

export type KeywordReport = {
  /** In the posting, backed by your facts, and on the page. */
  used: string[]
  /** Backed by your facts but not on the page: worth adding. */
  missing: string[]
  /** Not in your facts: real gaps. Never stuffed in. */
  gaps: string[]
}

const STANDARD_HEADINGS = [
  'summary', 'profile', 'about', 'experience', 'work experience', 'professional experience', 'employment',
  'employment history', 'work history', 'projects', 'personal projects', 'education', 'skills',
  'technical skills', 'certifications', 'certifications and licences', 'certifications and licenses',
  'licences', 'licenses', 'achievements', 'awards', 'honours', 'honors', 'volunteering',
  'volunteer experience', 'publications', 'languages', 'interests', 'training', 'courses',
  'personal details', 'declaration', 'references', 'research', 'leadership', 'activities',
]

// Private-use glyphs (icon fonts) and emoji come out of a PDF as boxes or nothing.
const ODD = /[-\u{1F000}-\u{1FAFF}☀-➿�]/u

const norm = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim()

function hasPhrase(haystack: string, phrase: string): boolean {
  const escaped = phrase.toLowerCase().trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (!escaped) return false
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(haystack)
}

function exampleAddress(label: string): string {
  const l = label.toLowerCase()
  if (l.includes('linkedin')) return 'linkedin.com/in/yourname'
  if (l.includes('github')) return 'github.com/yourname'
  return 'yoursite.com'
}

export function atsChecks(paper: HTMLElement, payload: ResumePayload): AtsCheck[] {
  const text = norm(paper.innerText)
  const basics = payload.inventory.basics
  const checks: AtsCheck[] = []

  const missingContact = [
    ['name', basics.fullName],
    ['email', basics.email],
    ['phone', basics.phone],
  ].filter(([, value]) => value && !text.includes(norm(String(value)).replace(/\s/g, ' ')))
  checks.push({
    id: 'contact',
    ok: Boolean(basics.fullName && basics.email) && missingContact.length === 0,
    title: 'Name and contact are plain text',
    detail: !basics.email
      ? 'Add your email: software looks for it near your name.'
      : missingContact.length
        ? `Not found as text on the page: ${missingContact.map(([k]) => k).join(', ')}.`
        : 'Your name, email and phone can be read as text.',
  })

  const headings = Array.from(paper.querySelectorAll<HTMLElement>('.resume-section h2'))
    .map((h) => h.innerText.trim())
    .filter(Boolean)
  const unusual = headings.filter((h) => !STANDARD_HEADINGS.includes(norm(h)))
  checks.push({
    id: 'headings',
    ok: unusual.length === 0,
    title: 'Section headings are ones software knows',
    detail: unusual.length
      ? `Rename to a common heading so software files it right: ${unusual.map((h) => `“${h}”`).join(', ')}.`
      : 'Headings like Experience and Education are easy to sort.',
  })

  const aside = paper.querySelector<HTMLElement>('.resume-aside')
  const twoColumns = Boolean(aside && aside.offsetHeight > 0 && aside.querySelector('.resume-section'))
  checks.push({
    id: 'columns',
    ok: !twoColumns,
    title: 'Reads top to bottom',
    detail: twoColumns
      ? 'This look has a side column. Some older software reads across both columns and mixes lines. A one-column look is safest for online forms.'
      : 'One column: the text comes out in the right order.',
  })

  const odd = ODD.test(paper.innerText)
  checks.push({
    id: 'symbols',
    ok: !odd,
    title: 'No symbols that turn into boxes',
    detail: odd
      ? 'There are icons or emoji in the text. Software may read them as boxes or skip them.'
      : 'Only plain letters, numbers and punctuation.',
  })

  const hidden = (basics.links ?? []).filter((l) => l.url && l.label && !/[./]/.test(l.label))
  checks.push({
    id: 'links',
    ok: hidden.length === 0,
    title: 'Links show their address',
    detail: hidden.length
      ? `Some software keeps only the text you see, so “${hidden[0].label}” loses its link. Show the address instead, like ${exampleAddress(hidden[0].label)}.`
      : 'Every link’s address can be read as text.',
  })

  return checks
}

/** Job keywords against the page, for a resume tailored to a job. Null otherwise. */
export function keywordReport(paper: HTMLElement, payload: ResumePayload): KeywordReport | null {
  const analysis = (payload.resume.targetJob as
    | { analysis?: { keywords?: string[]; supportedKeywords?: string[] } }
    | undefined)?.analysis
  const keywords = analysis?.keywords ?? []
  if (!keywords.length) return null
  const text = norm(paper.innerText)
  const backed = new Set((analysis?.supportedKeywords ?? []).map((k) => k.toLowerCase()))
  const report: KeywordReport = { used: [], missing: [], gaps: [] }
  for (const keyword of keywords) {
    if (hasPhrase(text, keyword)) report.used.push(keyword)
    else if (backed.has(keyword.toLowerCase())) report.missing.push(keyword)
    else report.gaps.push(keyword)
  }
  return report
}
