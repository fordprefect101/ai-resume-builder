import type { CSSProperties } from 'react'
import type { ResumePayload } from '../types/resume'
import { fontStack, knobsOf, lookOf, type Knobs } from '../templates/looks'

export { FONTS } from '../templates/looks'

/**
 * Design tab settings (api/design.py cleans the same keys and ranges). `look` picks a
 * look; every other key is a knob of the look that the person changed on top of it.
 */
export type Design = Partial<Omit<Knobs, 'accent'>> & {
  look?: string
  accent?: string
  /** The person's own "name and contact" alignment (centred or left headers only). */
  headerAlign?: 'center' | 'left'
  margin?: number
  paper?: 'a4' | 'letter'
  /** Auto spacing (editor/autoFit.ts). Missing: on, unless spacing was set by hand. */
  autoFit?: boolean
}

export const RANGES = {
  fontSize: { min: 9, max: 12, step: 0.5, unit: 'pt' },
  lineHeight: { min: 1.1, max: 1.6, step: 0.05, unit: '' },
  sectionGap: { min: 2, max: 28, step: 1, unit: 'px' },
  margin: { min: 24, max: 80, step: 2, unit: 'px' },
} as const

/** What a missing value means. The page and the PDF use the same numbers. */
export const DEFAULT_MARGIN = 56
export const DEFAULT_GAP = 18

/** Dark enough to read on white and to survive a black-and-white print. */
export const ACCENTS: Array<[string, string]> = [
  ['#1f2937', 'Ink'],
  ['#2457c5', 'Blue'],
  ['#1f6f50', 'Green'],
  ['#8a2b2b', 'Red'],
  ['#5b3f9e', 'Purple'],
  ['#0e7490', 'Teal'],
]

/** Page size in CSS pixels (96 per inch). */
export const PAPER = {
  a4: { width: 794, height: 1123, css: 'A4' },
  letter: { width: 816, height: 1056, css: 'letter' },
} as const

export function designOf(payload: ResumePayload): Design {
  return (payload.resume.design ?? {}) as Design
}

/** Every knob on the page: the look's, with the person's changes on top. */
export function pageKnobs(payload: ResumePayload, design: Design = designOf(payload)): Knobs {
  const knobs = knobsOf(lookOf(payload, design.look ?? null), design)
  if (design.headerAlign && (knobs.header === 'centered' || knobs.header === 'left')) {
    knobs.header = design.headerAlign === 'center' ? 'centered' : 'left'
  }
  return knobs
}

export function paperOf(design: Design) {
  return PAPER[design.paper ?? 'a4']
}

export function marginOf(design: Design): number {
  return design.margin ?? DEFAULT_MARGIN
}

/** WCAG contrast of a colour against white (1 to 21). */
export function contrastOnWhite(hex: string): number {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  const lum = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
  return 1.05 / (lum + 0.05)
}

/**
 * Inline style and data attributes that put the look and the design on the paper.
 * styles/app.css ("Looks") draws each data attribute; numbers go in as CSS values.
 */
export function paperStyle(design: Design, knobs: Knobs): { style: CSSProperties; data: Record<string, string> } {
  const accent = knobs.accent
  const style: Record<string, string | number> = {
    padding: `${marginOf(design)}px`,
    '--rs-margin': `${marginOf(design)}px`,
    fontSize: `${knobs.fontSize}pt`,
    lineHeight: knobs.lineHeight,
    '--rs-font': fontStack(knobs.font),
    '--rs-gap': `${knobs.sectionGap}px`,
  }
  if (accent) {
    style['--rs-accent'] = accent
    style['--rs-link'] = accent
  }
  const data: Record<string, string> = {
    'data-paper': design.paper ?? 'a4',
    'data-header': knobs.header,
    'data-body': knobs.body,
    'data-entry': knobs.entry,
    'data-skills': knobs.skills,
    'data-color': accent ? knobs.colorUse : 'none',
    'data-density': knobs.density,
    'data-name-size': knobs.nameSize,
    'data-name-case': knobs.nameCase,
    'data-name-color': accent ? knobs.nameColor : 'ink',
    'data-header-rule': knobs.headerRule,
    'data-heading': knobs.headingStyle,
    'data-bullets': knobs.bullets,
    'data-dividers': knobs.dividers,
  }
  const bleed = bleedOf(knobs)
  if (bleed) data['data-bleed'] = bleed
  // A colour the person picked themselves colours the name, headings and lines too.
  if (design.accent) data['data-accent'] = 'set'
  return { style: style as CSSProperties, data }
}

/** @page rule for printing: same paper and margins as the page on screen. */
/**
 * @page rule for printing. A look with a full-bleed side panel prints with no page
 * margin and puts the margin back as padding repeated on every page (styles/app.css),
 * so the panel's colour runs to the paper edge. Page breaks fall in the same places.
 */
export function printPageCss(design: Design, bleed = false): string {
  return `@page { size: ${paperOf(design).css}; margin: ${bleed ? 0 : marginOf(design)}px; }`
}

/** The side panel runs to the page edge: a tinted side column. */
export function bleedOf(knobs: Knobs): 'left' | 'right' | null {
  if (!knobs.accent || knobs.colorUse !== 'sidebar') return null
  return knobs.body === 'sidebar-left' ? 'left' : knobs.body === 'sidebar-right' ? 'right' : null
}

/**
 * Where the PDF will start each new page, measured on the page as drawn. It follows
 * the print rules: an entry, a bullet or a heading with what follows is not split
 * across pages unless it is taller than a page. Returns break positions (px from the
 * top of the paper) and the page count.
 */
export function measurePages(paper: HTMLElement, design: Design): { count: number; breaks: number[] } {
  // Editing helpers that sit in the page (AI options) never print: measure without them.
  // Hidden and shown again in the same task, so nothing flickers.
  const helpers = Array.from(paper.querySelectorAll<HTMLElement>('.pe-improve'))
  helpers.forEach((el) => (el.style.display = 'none'))
  try {
    return measure(paper, design)
  } finally {
    helpers.forEach((el) => el.style.removeProperty('display'))
  }
}

function measure(paper: HTMLElement, design: Design): { count: number; breaks: number[] } {
  const margin = marginOf(design)
  const room = paperOf(design).height - 2 * margin
  const origin = paper.getBoundingClientRect().top + margin
  const breaks: number[] = []
  let pageEnd = room
  let shift = 0
  let pending: HTMLElement | null = null // a heading waiting to stay with what follows

  const atoms: HTMLElement[] = []
  const collect = (el: HTMLElement) => {
    if (el.offsetHeight === 0 || el.closest('.pe-gutter, .pe-page-break, .pe-add-row')) return
    if (el.offsetHeight <= room || el.children.length === 0) {
      atoms.push(el)
      return
    }
    for (const child of Array.from(el.children) as HTMLElement[]) collect(child)
  }
  const header = paper.querySelector<HTMLElement>('.resume-header')
  if (header) collect(header)
  for (const section of Array.from(paper.querySelectorAll<HTMLElement>('.resume-section'))) {
    for (const part of Array.from(section.children) as HTMLElement[]) collect(part)
  }
  // Two columns: take the parts in the order they sit down the page.
  const unique = Array.from(new Set(atoms)).sort(
    (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top
  )

  for (const el of unique) {
    const rect = el.getBoundingClientRect()
    const top = rect.top - origin + shift
    const bottom = top + rect.height
    if (top >= pageEnd) {
      while (top >= pageEnd) {
        breaks.push(pageEnd - shift)
        pageEnd += room
      }
    } else if (bottom > pageEnd + 0.5 && rect.height <= room) {
      // Pushed to the next page whole, with its heading if one is waiting.
      const startEl = pending ?? el
      const startTop = startEl.getBoundingClientRect().top - origin + shift
      breaks.push(startTop - shift)
      shift += pageEnd - startTop
      pageEnd += room
    }
    pending = el.tagName === 'H2' ? el : null
  }
  return { count: breaks.length + 1, breaks }
}
