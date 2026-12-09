import { useEffect, useRef, useState, type RefObject } from 'react'
import type { ResumePayload } from '../types/resume'
import { DEFAULT_MARGIN, measurePages, pageKnobs, paperStyle, type Design } from './design'

export type SpacingKey = 'fontSize' | 'lineHeight' | 'sectionGap' | 'margin'
export type Spacing = Record<SpacingKey, number>
export const SPACING_KEYS: SpacingKey[] = ['fontSize', 'lineHeight', 'sectionGap', 'margin']

/** Text never goes below this (same floor as api/design.py MIN_FONT_SIZE). */
const MIN_FONT = 9
/** The loosest the page gets when there is little to say, and the tightest when there is a lot. */
const ROOMY = { lineHeight: 1.45, sectionGap: 22, margin: 60 }
const TIGHT = { lineHeight: 1.1, sectionGap: 4, margin: 28 }
const SPACING_STEPS = 12

/**
 * Auto spacing is on unless the person turned it off, or set spacing themselves before
 * it existed (an old resume with its own numbers keeps them).
 */
export function autoFitOn(design: Design): boolean {
  if (design.autoFit !== undefined) return design.autoFit
  return SPACING_KEYS.every((key) => design[key] === undefined)
}

/** Put a design on the paper element directly (used while measuring, before React draws it). */
export function applyToPaper(paper: HTMLElement, payload: ResumePayload, design: Design) {
  const { style, data } = paperStyle(design, pageKnobs(payload, design))
  for (const prop of ['font-size', 'line-height', '--rs-font', '--rs-gap', '--rs-accent', '--rs-link']) {
    paper.style.removeProperty(prop)
  }
  paper.removeAttribute('data-accent')
  for (const [key, value] of Object.entries(style)) {
    if (key.startsWith('--')) paper.style.setProperty(key, String(value))
    else paper.style.setProperty(key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), String(value))
  }
  for (const [key, value] of Object.entries(data)) paper.setAttribute(key, value)
}

const r2 = (n: number) => Math.round(n * 100) / 100

/**
 * Every spacing the page may take, roomiest first: spacing tightens in even steps at the
 * look's own text size, then the text shrinks half a point at a time down to 9 pt.
 */
function ladder(base: Spacing): Spacing[] {
  const roomy = {
    lineHeight: Math.max(base.lineHeight, ROOMY.lineHeight),
    sectionGap: Math.max(base.sectionGap, ROOMY.sectionGap),
    margin: Math.max(base.margin, ROOMY.margin),
  }
  const steps: Spacing[] = []
  for (let i = 0; i <= SPACING_STEPS; i += 1) {
    const t = i / SPACING_STEPS
    steps.push({
      fontSize: base.fontSize,
      lineHeight: r2(roomy.lineHeight + (TIGHT.lineHeight - roomy.lineHeight) * t),
      sectionGap: Math.round(roomy.sectionGap + (TIGHT.sectionGap - roomy.sectionGap) * t),
      margin: Math.round((roomy.margin + (TIGHT.margin - roomy.margin) * t) / 2) * 2,
    })
  }
  for (let size = base.fontSize - 0.5; size >= MIN_FONT - 1e-9; size -= 0.5) {
    steps.push({ ...TIGHT, fontSize: r2(size) })
  }
  return steps
}

/**
 * The roomiest spacing that still keeps the resume on the fewest pages it can reach
 * (one page if it can fit at 9 pt, else two). Two pages: the look's own spacing when it
 * already fits on two. More than two even at the tightest: the look's own spacing, since
 * squeezing would not save a page worth having.
 */
export function bestSpacing(
  paper: HTMLElement,
  payload: ResumePayload,
  design: Design,
  /** What the paper shows now, put back after measuring. */
  shown: Design = design
): Spacing {
  const knobs = pageKnobs(payload, design)
  const base: Spacing = {
    fontSize: knobs.fontSize,
    lineHeight: knobs.lineHeight,
    sectionGap: knobs.sectionGap,
    margin: DEFAULT_MARGIN,
  }
  const steps = ladder(base)
  const count = (spacing: Spacing) => {
    const trial = { ...design, ...spacing }
    applyToPaper(paper, payload, trial)
    return measurePages(paper, trial).count
  }
  try {
    const fewest = count(steps[steps.length - 1])
    if (fewest > 2) return base
    // Two pages either way: keep the look's own spacing if it already gets there, a
    // half-empty second page is normal. Only open up when it all fits on one.
    if (fewest === 2 && count(base) <= 2) return base
    // Pages only go down as spacing tightens: find the first (roomiest) step that reaches `fewest`.
    let lo = 0
    let hi = steps.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (count(steps[mid]) <= fewest) hi = mid
      else lo = mid + 1
    }
    return steps[lo]
  } finally {
    applyToPaper(paper, payload, shown)
  }
}

const sameSpacing = (a: Spacing | null, b: Spacing | null) =>
  Boolean(a && b && SPACING_KEYS.every((key) => a[key] === b[key]))

/**
 * Keeps the page filled: after the content stops changing for a moment, measures the
 * paper and picks the spacing. Nothing is saved, so history and Undo stay about the
 * person's own changes; the PDF prints the page as shown, so it matches.
 */
export function useAutoFit({
  payload,
  design,
  pageRef,
  enabled,
}: {
  payload: ResumePayload
  design: Design
  pageRef: RefObject<HTMLElement | null>
  enabled: boolean
}): Spacing | null {
  const [fit, setFit] = useState<Spacing | null>(null)
  const fitRef = useRef<Spacing | null>(null)
  // Everything that changes how tall the content is, except the spacing itself.
  const contentKey = enabled ? JSON.stringify([payload.inventory, payload.resume, payload.templateId]) : ''

  useEffect(() => {
    if (!enabled) return
    let live = true
    let timer = 0
    const attempt = async () => {
      await document.fonts?.ready
      const paper = pageRef.current?.querySelector<HTMLElement>('.resume-paper')
      if (!live || !paper) return
      // Don't move the page under someone typing on it: look again shortly.
      if (paper.contains(document.activeElement) && document.activeElement !== paper) {
        timer = window.setTimeout(attempt, 900)
        return
      }
      const next = bestSpacing(paper, payload, design, { ...design, ...(fitRef.current ?? {}) })
      if (!sameSpacing(fitRef.current, next)) {
        fitRef.current = next
        setFit(next)
      }
    }
    timer = window.setTimeout(attempt, 900)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
    // contentKey stands in for payload and design.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentKey, enabled, pageRef])

  return enabled ? fit : null
}
