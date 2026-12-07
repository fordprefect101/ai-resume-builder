import type { ResumePayload } from '../types/resume'
import type { ResumeTemplate } from '../templates/templates'
import { orderSections } from '../templates/templates'

/** Blocks that are not list sections but can be moved, hidden and renamed too. */
export const PSEUDO_BLOCKS = ['summary', 'skills'] as const

/**
 * The page order of every block: the person's own order once they moved something
 * (resume.blockOrder), otherwise the template's (summary first, skills top or bottom).
 */
export function pageBlocks(
  payload: ResumePayload,
  template: ResumeTemplate,
  sectionOrder: string[] = payload.resume.sectionOrder,
  own = true
): string[] {
  const sections = payload.inventory.sections
  const saved = own ? payload.resume.blockOrder : undefined
  if (saved && saved.length) {
    const known = new Set([...Object.keys(sections), ...PSEUDO_BLOCKS])
    const out = saved.filter((key) => known.has(key))
    for (const key of [...PSEUDO_BLOCKS, ...sectionOrder]) if (!out.includes(key) && known.has(key)) out.push(key)
    return out
  }
  const ordered = orderSections(sectionOrder.filter((k) => sections[k]), template)
  return template.skillsPosition === 'top'
    ? ['summary', 'skills', ...ordered]
    : ['summary', ...ordered, 'skills']
}

export function isHidden(payload: ResumePayload, block: string): boolean {
  return (payload.resume.hiddenBlocks ?? []).includes(block)
}

/** The heading shown for a block: the person's, then the template's, then the default. */
export function blockTitle(payload: ResumePayload, template: ResumeTemplate, block: string): string {
  const own = payload.resume.blockTitles?.[block]
  if (own) return own
  if (block === 'summary') return template.summaryLabel
  if (block === 'skills') return template.sectionTitles?.skills ?? 'Skills'
  return template.sectionTitles?.[block] ?? payload.inventory.sections[block]?.title ?? block
}

/** How many things a block shows (for the outline). */
export function blockCount(payload: ResumePayload, block: string): number {
  if (block === 'summary') return payload.resume.summary?.trim() ? 1 : 0
  if (block === 'skills') return payload.inventory.skills.length
  return (payload.resume.includedIds[block] ?? []).length
}

/** A block has something to print. */
export function blockHasContent(payload: ResumePayload, block: string): boolean {
  return blockCount(payload, block) > 0
}

export function isCustomSection(block: string): boolean {
  return block.startsWith('custom_')
}

/** Move one key in a list to a new index (drag and drop). */
export function moveInList<T>(list: T[], from: number, to: number): T[] {
  const out = [...list]
  const [item] = out.splice(from, 1)
  out.splice(to, 0, item)
  return out
}
