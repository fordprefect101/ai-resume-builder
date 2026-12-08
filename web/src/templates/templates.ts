// Resume templates. A template is a format plus a look, both defined as data in
// api/templates.json, which the server reads too (one file, so the two never drift).
//
// - A format is what a market expects: which sections lead, where skills sit, what the
//   summary and some sections are called, and the extra blocks some formats print.
//   payload.templateId is the format; the server chooses one until the person picks.
// - A look is how the page appears: a set of knob values (looks.ts turns them into the
//   page). payload.resume.design.look names it; with none, the format's own look is used.
//
// Switching either never changes or loses anything the person wrote.
import data from '../../../api/templates.json'

export type ResumeTemplate = {
  id: string
  name: string
  /** Where this format is the usual expectation. */
  markets: string[]
  /** One line shown in the picker. */
  description: string
  /** Sections moved to the top, in this order. The rest keep the person's own order. */
  leadSections: string[]
  /** Where the skills line goes. */
  skillsPosition: 'top' | 'bottom'
  /** What the summary is called on the page. */
  summaryLabel: string
  /** Section headings this format names differently, e.g. "Languages known". */
  sectionTitles?: Record<string, string>
  /** Prints date of birth, father's name and the like (government and biodata formats). */
  personalDetails?: boolean
  /** Prints the "I hereby declare" line with place, date and a signature space. */
  declaration?: boolean
  /** The look used until the person picks another. */
  look: string
}

export const TEMPLATES = data.formats as ResumeTemplate[]

export const DEFAULT_TEMPLATE_ID = 'classic'

export function templateById(id: string | undefined | null): ResumeTemplate {
  return TEMPLATES.find((template) => template.id === id) ?? TEMPLATES[0]
}

/** The person's section order, with the template's lead sections moved to the top. */
export function orderSections(personOrder: string[], template: ResumeTemplate): string[] {
  const lead = template.leadSections.filter((section) => personOrder.includes(section))
  return [...lead, ...personOrder.filter((section) => !lead.includes(section))]
}
