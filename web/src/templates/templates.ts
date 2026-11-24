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
    name: 'UK two-page CV',
    group: 'General',
    markets: ['UK'],
    description: 'Personal statement and key skills first, with room to run to two pages.',
    leadSections: [],
    skillsPosition: 'top',
    summaryLabel: 'Personal statement',
  },
  {
    id: 'europass',
    name: 'Europass style',
    group: 'General',
    markets: ['Europe'],
    description: 'Dates on the left of every entry, in the order European employers know.',
    leadSections: ['experience', 'education', 'languages'],
    skillsPosition: 'bottom',
    summaryLabel: 'About me',
  },
  {
    id: 'career-changer',
    name: 'Career changer',
    group: 'General',
    markets: ['India', 'US', 'UK', 'Europe'],
    description: 'Skills and relevant projects first, so a new direction reads clearly.',
    leadSections: ['projects', 'volunteering', 'certifications'],
    skillsPosition: 'top',
    summaryLabel: 'Profile',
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

// Industry templates continue here.
TEMPLATES.push(
  {
    id: 'sales',
    name: 'Sales and business',
    group: 'Industry',
    markets: ['India', 'US', 'UK', 'Europe'],
    description: 'Results up front: experience and achievements lead, numbers stand out.',
    leadSections: ['experience', 'achievements'],
    skillsPosition: 'bottom',
    summaryLabel: 'Profile',
  },
  {
    id: 'finance',
    name: 'Finance and accounting',
    group: 'Industry',
    markets: ['India', 'US', 'UK', 'Europe'],
    description: 'Conservative serif look, with certifications right after experience.',
    leadSections: ['experience', 'certifications', 'education'],
    skillsPosition: 'bottom',
    summaryLabel: 'Summary',
  },
  {
    id: 'marketing',
    name: 'Marketing and content',
    group: 'Industry',
    markets: ['India', 'US', 'UK', 'Europe'],
    description: 'A confident accent colour, with campaigns and projects near the top.',
    leadSections: ['experience', 'projects'],
    skillsPosition: 'top',
    summaryLabel: 'Profile',
  },
  {
    id: 'consulting',
    name: 'Consulting and management',
    group: 'Industry',
    markets: ['India', 'US', 'UK', 'Europe'],
    description: 'Formal and dense: experience, then education, then achievements.',
    leadSections: ['experience', 'education', 'achievements'],
    skillsPosition: 'bottom',
    summaryLabel: 'Summary',
  },
  {
    id: 'healthcare',
    name: 'Healthcare and nursing',
    group: 'Industry',
    markets: ['India', 'US', 'UK', 'Europe'],
    description: 'Licences and registrations first, then clinical experience.',
    leadSections: ['certifications', 'experience', 'education'],
    skillsPosition: 'bottom',
    summaryLabel: 'Profile',
  },
  {
    id: 'teaching',
    name: 'Teaching and education',
    group: 'Industry',
    markets: ['India', 'US', 'UK', 'Europe'],
    description: 'Teaching experience, qualifications and certifications in that order.',
    leadSections: ['experience', 'education', 'certifications'],
    skillsPosition: 'bottom',
    summaryLabel: 'Teaching profile',
  },
  {
    id: 'data',
    name: 'Data and analytics',
    group: 'Industry',
    markets: ['India', 'US', 'UK', 'Europe'],
    description: 'Tools and methods up top, with projects close to experience.',
    leadSections: ['experience', 'projects', 'certifications'],
    skillsPosition: 'top',
    summaryLabel: 'Summary',
  },
  {
    id: 'india-private',
    name: 'Indian private sector',
    group: 'General',
    markets: ['India'],
    description: 'The modern Indian format: no personal details, marks shown for freshers.',
    leadSections: [],
    skillsPosition: 'top',
    summaryLabel: 'Summary',
    sectionTitles: { languages: 'Languages known' },
  },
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
  {
    id: 'legal',
    name: 'Legal',
    group: 'Industry',
    markets: ['India', 'US', 'UK', 'Europe'],
    description: 'Formal serif layout: experience, education, then bar admissions.',
    leadSections: ['experience', 'education', 'certifications', 'publications'],
    skillsPosition: 'bottom',
    summaryLabel: 'Profile',
    sectionTitles: { certifications: 'Bar admissions and licences' },
  },
  {
    id: 'hospitality',
    name: 'Hospitality, retail and service',
    group: 'Industry',
    markets: ['India', 'US', 'UK', 'Europe'],
    description: 'Friendly and short: experience, languages and certificates up front.',
    leadSections: ['experience', 'languages', 'certifications'],
    skillsPosition: 'top',
    summaryLabel: 'About me',
  },
  {
    id: 'creative',
    name: 'Design and creative',
    group: 'Industry',
    markets: ['India', 'US', 'UK', 'Europe'],
    description: 'Two columns with a side panel. Striking, but some screening software reads it less well.',
    leadSections: ['experience', 'projects'],
    skillsPosition: 'top',
    summaryLabel: 'Profile',
    sectionTitles: { certifications: 'Certifications' },
    sidebar: ['skills', 'certifications', 'languages'],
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
