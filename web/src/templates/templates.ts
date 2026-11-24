// Resume templates. A template only changes how the same resume is laid out: which
// sections lead, where skills sit, what the summary is called, and the look. Switching
// templates never changes or loses anything the person wrote.
//
// Every id here must also be listed in api/templates.py (the server checks a saved
// choice against that list; evals/run_evals.py keeps the two in step).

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
    id: 'software',
    name: 'Software and IT',
    group: 'Industry',
    markets: ['India', 'US', 'UK', 'Europe'],
    description: 'Skills up top and projects before education, as tech hiring expects.',
    leadSections: ['experience', 'projects'],
    skillsPosition: 'top',
    summaryLabel: 'Summary',
  },
]

export const DEFAULT_TEMPLATE_ID = 'classic'

export function templateById(id: string | undefined | null): ResumeTemplate {
  return TEMPLATES.find((template) => template.id === id) ?? TEMPLATES[0]
}

/** The person's section order, with the template's lead sections moved to the top. */
export function orderSections(personOrder: string[], template: ResumeTemplate): string[] {
  const lead = template.leadSections.filter((section) => personOrder.includes(section))
  return [...lead, ...personOrder.filter((section) => !lead.includes(section))]
}
