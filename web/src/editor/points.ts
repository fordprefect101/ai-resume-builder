import type { DerivedClaim, ResumePayload } from '../types/resume'
import { escapePlain } from './marks'

/** Sections whose entries hold points (api/section_registry.py "polishBullets"). */
export const POINT_SECTIONS = new Set(['experience', 'projects', 'volunteering'])

/** Which list of points: an entry's own, or one project's inside a job. */
export type PointsKey = { section: string; itemId: string; projectId: string | null }

export function pointsKeyId(key: PointsKey): string {
  return `${key.section}/${key.itemId}/${key.projectId ?? ''}`
}

function matches(claim: DerivedClaim, key: PointsKey) {
  return (
    Boolean(claim.itemId) &&
    claim.section === key.section &&
    claim.itemId === key.itemId &&
    (claim.projectId || null) === key.projectId
  )
}

function byOrder(a: DerivedClaim, b: DerivedClaim) {
  return (a.order ?? 0) - (b.order ?? 0)
}

/** Points on this resume, in order. */
export function shownPoints(payload: ResumePayload, key: PointsKey): DerivedClaim[] {
  return (payload.claims ?? [])
    .filter((c) => matches(c, key) && c.onResume !== false)
    .sort(byOrder)
}

/** Points taken off this resume but kept in the master resume. */
export function removedPoints(payload: ResumePayload): DerivedClaim[] {
  return (payload.claims ?? []).filter((c) => Boolean(c.itemId) && c.onResume === false)
}

export function hasPoints(payload: ResumePayload, key: PointsKey): boolean {
  return (payload.claims ?? []).some((c) => matches(c, key))
}

/** A point's text as marked text: older points are plain, so their * and + are escaped. */
export function markedContent(point: DerivedClaim): string {
  return point.marks ? point.content : escapePlain(point.content)
}

/**
 * The marked texts to draw for a list of points: the unsaved draft when there is
 * one, else the saved points. `fallback` is the entry's bullets copy, used when the
 * payload has no points for it (old or sample data).
 */
export function pointTexts(
  payload: ResumePayload,
  key: PointsKey,
  drafts: Map<string, string[]>,
  fallback: string[]
): string[] {
  const draft = drafts.get(pointsKeyId(key))
  if (draft) return draft
  if (hasPoints(payload, key)) return shownPoints(payload, key).map(markedContent)
  return fallback.map(escapePlain)
}

/**
 * What a new entry needs before it can be saved (api/section_registry.py
 * "requiredFields"), with the words shown to the person.
 */
export const NEW_ENTRY_FIELDS: Record<string, Array<[string, string]>> = {
  experience: [['title', 'Job title'], ['company', 'Company']],
  projects: [['name', 'Project name']],
  education: [['degree', 'Degree or course'], ['institution', 'School or college']],
  achievements: [['title', 'Achievement']],
  certifications: [['title', 'Certificate']],
  volunteering: [['role', 'Role'], ['organization', 'Organisation']],
  publications: [['title', 'Title']],
  languages: [['title', 'Language']],
}

export function newEntryFields(section: string): Array<[string, string]> {
  return NEW_ENTRY_FIELDS[section] ?? [['title', 'Title']]
}
