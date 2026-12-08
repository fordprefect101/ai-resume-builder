// Looks: how the page appears, as knob values (api/templates.json). The page reads the
// knobs as data attributes and CSS variables on .resume-paper (editor/design.ts
// paperStyle); the rules for each knob value live in styles/app.css under "Looks".
// A person's own Design tab changes are knob values too and sit on top of the look.
import data from '../../../api/templates.json'
import type { ResumePayload } from '../types/resume'
import { templateById } from './templates'

export type FontId = 'arial' | 'helvetica' | 'geist' | 'georgia' | 'times' | 'lato' | 'plex' | 'sourceserif'

export type Knobs = {
  // Structure: how the page is laid out.
  header: 'centered' | 'left' | 'split' | 'banner' | 'headline' | 'sidebar'
  body: 'single' | 'sidebar-left' | 'sidebar-right' | 'heading-gutter' | 'date-gutter'
  entry: 'stacked' | 'one-line' | 'company-first' | 'timeline'
  skills: 'line' | 'tags' | 'grouped' | 'grid'
  colorUse: 'none' | 'headings' | 'sidebar' | 'band' | 'stripe'
  // Type and finish.
  font: FontId
  fontSize: number
  lineHeight: number
  sectionGap: number
  accent: string | null
  density: 'regular' | 'tight'
  nameSize: 'small' | 'medium' | 'large' | 'xlarge'
  nameCase: 'normal' | 'upper'
  nameColor: 'ink' | 'accent'
  headerRule: 'none' | 'thin' | 'thick' | 'double'
  headingStyle: 'rule' | 'above' | 'bar' | 'band' | 'caps' | 'plain' | 'smallcaps'
  bullets: 'dot' | 'dash' | 'none'
  dividers: 'none' | 'line'
}

export type KnobKey = keyof Knobs

export type Look = Partial<Knobs> & {
  id: string
  name: string
  description: string
  /** Shown in the Design tab gallery (the others are formats' own looks). */
  gallery?: boolean
  /** The reading-order check passes cleanly (look-check.mjs keeps this honest). */
  atsSafe: boolean
  /** Blocks in the side column, for looks that have one. */
  sidebar?: string[]
}

export const BASE_KNOBS = data.base as unknown as Knobs
export const KNOB_KEYS = Object.keys(BASE_KNOBS) as KnobKey[]
export const STRUCTURAL_KNOBS = data.structuralKnobs as KnobKey[]
export const LOOKS = data.looks as unknown as Look[]
export const GALLERY_LOOKS = LOOKS.filter((look) => look.gallery)
/** Blocks in the side column when a look has one and does not say which. */
export const DEFAULT_SIDEBAR: string[] = data.defaultSidebar

/** id, label, CSS font stack. The three open-licence fonts are bundled (styles/fonts.css). */
export const FONTS: Array<[FontId, string, string]> = [
  ['arial', 'Arial', 'Arial, Helvetica, sans-serif'],
  ['helvetica', 'Helvetica', "'Helvetica Neue', Helvetica, Arial, sans-serif"],
  ['geist', 'Geist', "Geist, 'Helvetica Neue', Arial, sans-serif"],
  ['lato', 'Lato', 'Lato, Arial, sans-serif'],
  ['plex', 'IBM Plex Sans', "'IBM Plex Sans', Arial, sans-serif"],
  ['georgia', 'Georgia', "Georgia, 'Times New Roman', serif"],
  ['times', 'Times', "'Times New Roman', Times, Georgia, serif"],
  ['sourceserif', 'Source Serif', "'Source Serif 4', Georgia, serif"],
]

export function fontStack(font: FontId): string {
  return FONTS.find(([id]) => id === font)?.[2] ?? FONTS[0][2]
}

export function lookById(id: string | undefined | null): Look | undefined {
  return LOOKS.find((look) => look.id === id)
}

/** Every knob of a look, base values filled in. */
export function lookKnobs(look: Look | undefined): Knobs {
  const knobs = { ...BASE_KNOBS }
  if (!look) return knobs
  for (const key of KNOB_KEYS) {
    if (look[key] !== undefined) (knobs as Record<string, unknown>)[key] = look[key]
  }
  return knobs
}

/** The look on the page: the person's pick, else the format's own. */
export function lookOf(payload: ResumePayload, lookId?: string | null): Look {
  const design = (payload.resume.design ?? {}) as { look?: string }
  return (
    lookById(lookId !== undefined ? lookId : design.look) ??
    lookById(templateById(payload.templateId).look) ??
    LOOKS[0]
  )
}

/** The look's knobs with the person's own changes (Design tab) on top. */
export function knobsOf(look: Look, design: Partial<Record<KnobKey, unknown>>): Knobs {
  const knobs = lookKnobs(look)
  for (const key of KNOB_KEYS) {
    const value = design[key]
    if (value !== undefined && value !== null) (knobs as Record<string, unknown>)[key] = value
  }
  return knobs
}

/** How many layout knobs two looks differ on (gallery looks differ on at least 2). */
export function layoutDistance(a: Knobs, b: Knobs): number {
  return STRUCTURAL_KNOBS.filter((key) => a[key] !== b[key]).length
}
