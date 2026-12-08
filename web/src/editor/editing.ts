import type { SkillGroup } from '../types/resume'
import type { PointsKey } from './points'

export type Link = { label: string; url: string }
export type Edit = Record<string, unknown> & { type: string }

/** What the resume page needs to be editable. Absent: the page is read-only. */
export type PageEditing = {
  drafts: Map<string, string[]>
  setField: (section: string, itemId: string, field: string, value: string) => void
  setSummary: (text: string) => void
  /** Plain skills (no groups) or groups; one unnamed group = a plain list. */
  setSkillGroups: (groups: SkillGroup[], now?: boolean) => void
  setBlockTitle: (block: string, title: string) => void
  /** `now` saves at once (Enter, paste); typing waits for a pause. */
  setPoints: (key: PointsKey, texts: string[], now?: boolean) => void
  setBasic: (field: 'fullName' | 'email' | 'phone' | 'location', value: string) => void
  setLinks: (links: Link[]) => void
  setList: (section: string, itemId: string, field: 'technologies', values: string[]) => void
  setProjectField: (
    section: string,
    itemId: string,
    projectId: string,
    field: 'name' | 'technologies',
    value: string | string[]
  ) => void
  /** Buttons: save pending typing first, then this edit at once. Returns created ids. */
  act: (edit: Edit) => Promise<Array<{ section: string; itemId?: string }>>
  setBlockOrder: (order: string[]) => void
  hideBlock: (block: string, hidden: boolean) => void
  reorderItems: (section: string, itemIds: string[]) => void
  moveItem: (section: string, itemId: string, direction: -1 | 1) => void
  movePoint: (key: PointsKey, from: number, to: number) => void
  movePointTo: (key: PointsKey, index: number, target: PointsKey) => void
  addEntry: (section: string, fields: Record<string, string>) => Promise<string | undefined>
  /** The saved id of the bullet at a position, after pending typing is saved. */
  pointId: (key: PointsKey, index: number) => Promise<string | null>
  /** AI: up to three better wordings of a bullet's text. Saves nothing. */
  improvePoint: (key: PointsKey, text: string) => Promise<string[]>
}
