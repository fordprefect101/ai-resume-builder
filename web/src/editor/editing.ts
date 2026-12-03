import type { PointsKey } from './points'

/** What the resume page needs to be editable. Absent: the page is read-only. */
export type PageEditing = {
  drafts: Map<string, string[]>
  setField: (section: string, itemId: string, field: string, value: string) => void
  setSummary: (text: string) => void
  setSkills: (skills: string[]) => void
  setSectionTitle: (section: string, title: string) => void
  /** `now` saves at once (Enter, paste); typing waits for a pause. */
  setPoints: (key: PointsKey, texts: string[], now?: boolean) => void
}
