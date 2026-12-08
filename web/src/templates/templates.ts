// Resume templates. A template only changes how the same resume is laid out: which
// sections lead, where skills sit, what the summary is called, and the look. Switching
// templates never changes or loses anything the person wrote.
//
// Every id here must also be listed in api/templates.py (the server checks a saved
// choice against that list, and chooses one automatically until the person picks;
// evals/run_evals.py keeps the two in step). Retired templates are moved to these
// there, keeping their headings, order, colour and font.

export type TemplateGroup = 'General' | 'Industry'

export type ResumeTemplate = {
  id: string
  name: string
  group: TemplateGroup
  /** Where this layout is the usual expectation. */
  markets: string[]
  /** One line shown in the picker. */
  description: string
  /** Sections moved to the top, in this order. The rest keep the person's own order. */
  leadSections: string[]
  /** Where the skills line goes. */
  skillsPosition: 'top' | 'bottom'
  /** What the summary is called on the page. */
  summaryLabel: string
  /** Section headings this template names differently, e.g. "Languages known". */
  sectionTitles?: Record<string, string>
  /** Prints date of birth, father's name and the like (government and biodata formats). */
  personalDetails?: boolean
  /** Prints the "I hereby declare" line with place, date and a signature space. */
  declaration?: boolean
  /** Sections (and skills) placed in a side column. Two-column designs only. */
  sidebar?: string[]
}

export const TEMPLATES: ResumeTemplate[] = [
  {
    id: 'classic',
    name: 'Classic',
    group: 'General',
    markets: ['India', 'US', 'UK', 'Europe'],
    description: 'Centred name, clear rules between sections. Safe for any job.',
    leadSections: [],
    skillsPosition: 'top',
    summaryLabel: 'Summary',
  },
  {
    id: 'modern',
    name: 'Modern minimal',
    group: 'General',
    markets: ['India', 'US', 'UK', 'Europe'],
    description: 'Left-aligned, lots of white space and a single accent colour.',
    leadSections: [],
    skillsPosition: 'top',
    summaryLabel: 'Profile',
  },
  {
    id: 'us-one-page',
    name: 'US one-page',
    group: 'General',
    markets: ['US'],
    description: 'Tight spacing to fit one page, contact details on a single line.',
    leadSections: [],
    skillsPosition: 'bottom',
    summaryLabel: 'Summary',
  },
  {
    id: 'student',
    name: 'Student or fresher',
    group: 'General',
    markets: ['India', 'US', 'UK', 'Europe'],
    description: 'Education first, then projects and internships. For your first job.',
    leadSections: ['education', 'projects'],
    skillsPosition: 'top',
    summaryLabel: 'Career objective',
  },
  {
    id: 'uk-cv',
    name: 'CV (UK and Europe)',
    group: 'General',
    markets: ['UK', 'Europe'],
    description: 'Personal statement and key skills first, with room to run to two pages.',
    leadSections: [],
    skillsPosition: 'top',
    summaryLabel: 'Personal statement',
  },
]

// Formats with rules of their own.
TEMPLATES.push(
  {
    id: 'india-govt',
    name: 'Government job or biodata',
    group: 'General',
    markets: ['India'],
    description: 'For government, PSU and local jobs: personal details and the declaration.',
    leadSections: ['education', 'experience'],
    skillsPosition: 'bottom',
    summaryLabel: 'Career objective',
    sectionTitles: { languages: 'Languages known' },
    personalDetails: true,
    declaration: true,
  },
  {
    id: 'academic',
    name: 'Academic CV',
    group: 'Industry',
    markets: ['India', 'US', 'UK', 'Europe'],
    description: 'Education and publications first; runs to as many pages as needed.',
    leadSections: ['education', 'publications', 'experience', 'achievements'],
    skillsPosition: 'bottom',
    summaryLabel: 'Research interests',
    sectionTitles: { experience: 'Research and teaching experience', achievements: 'Awards and grants' },
  },
)

export const DEFAULT_TEMPLATE_ID = 'classic'

export function templateById(id: string | undefined | null): ResumeTemplate {
  return TEMPLATES.find((template) => template.id === id) ?? TEMPLATES[0]
}

/** The person's section order, with the template's lead sections moved to the top. */
export function orderSections(personOrder: string[], template: ResumeTemplate): string[] {
  const lead = template.leadSections.filter((section) => personOrder.includes(section))
  return [...lead, ...personOrder.filter((section) => !lead.includes(section))]
}
