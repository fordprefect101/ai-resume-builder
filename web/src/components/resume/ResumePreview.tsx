import type { ResumeItem, ResumePayload, ResumeProject } from '../../types/resume'
import { activeProjects, activeVariantView } from '../../types/resume'
import { orderSections, templateById } from '../../templates/templates'

type Props = {
  payload: ResumePayload
  variantId?: string | null
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function list(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map((item) => String(item)).filter(Boolean)
    : []
}

function dateRange(item: ResumeItem): string {
  return [text(item.startDate), text(item.endDate)].filter(Boolean).join(' – ')
}

function ItemHeader({
  primary,
  secondary,
  meta,
}: {
  primary: string
  secondary?: string
  meta?: string
}) {
  return (
    <div className="resume-item-heading">
      <div>
        <strong>{primary || 'Untitled item'}</strong>
        {secondary && <span>{secondary}</span>}
      </div>
      {meta && <time>{meta}</time>}
    </div>
  )
}

/**
 * A project done inside a job. A project with no points yet is left off the paper,
 * so there is never a heading with nothing under it. Keys are positions, not text,
 * because two points can repeat.
 */
function ProjectView({ project }: { project: ResumeProject }) {
  const points = list(project.bullets)
  if (points.length === 0) return null
  const technologies = list(project.technologies)

  return (
    <div className="resume-project">
      <h3 className="resume-project-heading">
        <strong>{project.name || 'Untitled project'}</strong>
        {technologies.length > 0 && <span>{technologies.join(' · ')}</span>}
      </h3>
      <ul>
        {points.map((point, index) => (
          <li key={index}>{point}</li>
        ))}
      </ul>
    </div>
  )
}

function ResumeItemView({
  section,
  item,
}: {
  section: string
  item: ResumeItem
}) {
  const bullets = list(item.bullets)

  if (section === 'experience') {
    return (
      <article className="resume-item">
        <ItemHeader
          primary={text(item.title)}
          secondary={[text(item.company), text(item.location)]
            .filter(Boolean)
            .join(' · ')}
          meta={dateRange(item)}
        />
        {bullets.length > 0 && (
          <ul>{bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul>
        )}
        {activeProjects(item).map((project) => (
          <ProjectView key={project.id} project={project} />
        ))}
      </article>
    )
  }

  if (section === 'projects') {
    const technologies = list(item.technologies)
    return (
      <article className="resume-item">
        <ItemHeader
          primary={text(item.name)}
          secondary={technologies.join(' · ')}
        />
        {text(item.description) && <p>{text(item.description)}</p>}
        {bullets.length > 0 && (
          <ul>{bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul>
        )}
      </article>
    )
  }

  if (section === 'education') {
    return (
      <article className="resume-item">
        <ItemHeader
          primary={text(item.degree)}
          secondary={[text(item.institution), text(item.location), text(item.score)]
            .filter(Boolean)
            .join(' · ')}
          meta={dateRange(item)}
        />
      </article>
    )
  }

  if (section === 'achievements') {
    return (
      <article className="resume-item">
        <ItemHeader
          primary={text(item.title)}
          meta={text(item.date)}
        />
        {text(item.description) && <p>{text(item.description)}</p>}
      </article>
    )
  }

  // Certifications, volunteering, publications and any custom section.
  return (
    <article className="resume-item">
      <ItemHeader
        primary={text(item.role) || text(item.title) || text(item.name)}
        secondary={[
          text(item.organization),
          text(item.issuer),
          text(item.venue),
          text(item.authors),
        ]
          .filter(Boolean)
          .join(' · ')}
        meta={text(item.date) || dateRange(item)}
      />
      {text(item.description) && <p>{text(item.description)}</p>}
      {bullets.length > 0 && (
        <ul>{bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul>
      )}
    </article>
  )
}

export function ResumePreview({ payload, variantId = null }: Props) {
  const { basics, skills, sections } = payload.inventory
  const view = activeVariantView(payload, variantId)
  const { includedIds, summary } = view
  const template = templateById(payload.templateId)
  const sectionOrder = orderSections(view.sectionOrder, template)
  const title = 'title' in view ? view.title : payload.resume.title
  const contact = [basics.email, basics.phone, basics.location].filter(Boolean)
  const personal = payload.personalDetails ?? {}
  const personalCandidates: Array<[string, string | undefined]> = [
    ['Date of birth', personal.dateOfBirth],
    ["Father's name", personal.fatherName],
    ['Gender', personal.gender],
    ['Marital status', personal.maritalStatus],
    ['Nationality', personal.nationality],
  ]
  const personalRows = personalCandidates.filter(
    (row): row is [string, string] => Boolean(row[1])
  )
  const skillsBlock = skills.length > 0 && (
    <section className="resume-section">
      <h2>Skills</h2>
      <p>{skills.join(' · ')}</p>
    </section>
  )

  const sidebar = template.sidebar ?? []
  const summaryBlock = (
    <section className="resume-section">
      <h2>{template.summaryLabel}</h2>
      <p>{summary}</p>
    </section>
  )
  const renderSection = (sectionKey: string) => {

        const section = sections[sectionKey]
        if (!section) return null
        const visible = new Set(includedIds[sectionKey] ?? [])
        const items = section.items.filter((item) => visible.has(item.id))
        if (items.length === 0) return null

        if (sectionKey === 'languages') {
          return (
            <section className="resume-section" key={sectionKey}>
              <h2>{template.sectionTitles?.[sectionKey] ?? section.title}</h2>
              <p>
                {items.map((item) => languageLine(item)).join(' · ')}
              </p>
            </section>
          )
        }

        return (
          <section className="resume-section" key={sectionKey}>
            <h2>{template.sectionTitles?.[sectionKey] ?? section.title}</h2>
            {items.map((item) => (
              <ResumeItemView
                key={item.id}
                section={sectionKey}
                item={item}
              />
            ))}
          </section>
        )
      }

  return (
    <div
      className={`resume-paper tpl-${template.id}`}
      data-template={template.id}
      aria-label="Live resume preview"
    >
      <header className="resume-header">
        <h1>{basics.fullName || 'Your Name'}</h1>
        {title && title !== 'General Resume' && (
          <p className="resume-variant-title">{title}</p>
        )}
        {contact.length > 0 && <p>{contact.join(' · ')}</p>}
        {(basics.links ?? []).length > 0 && (
          <nav aria-label="Profile links">
            {(basics.links ?? []).map((link, index) => (
              <a key={`${link.label ?? 'link'}-${link.url ?? index}`} href={link.url}>
                {link.label || link.url}
              </a>
            ))}
          </nav>
        )}
      </header>

      {summary && !sidebar.length && summaryBlock}

      {template.skillsPosition === 'top' && !template.sidebar?.includes('skills') && skillsBlock}

      {sidebar.length > 0 ? (
        <div className="resume-columns">
          <aside className="resume-aside">
            {sidebar.includes('skills') && skillsBlock}
            {sectionOrder.filter((key) => sidebar.includes(key)).map(renderSection)}
          </aside>
          <div className="resume-main">
            {summary && summaryBlock}
            {sectionOrder.filter((key) => !sidebar.includes(key)).map(renderSection)}
          </div>
        </div>
      ) : (
        sectionOrder.map(renderSection)
      )}

      {template.skillsPosition === 'bottom' && skillsBlock}

      {template.personalDetails && personalRows.length > 0 && (
        <section className="resume-section resume-personal">
          <h2>Personal details</h2>
          <dl>
            {personalRows.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {template.declaration && payload.declaration?.include && (
        <section className="resume-section resume-declaration">
          <h2>Declaration</h2>
          <p>{payload.declaration.text}</p>
          <div className="resume-signature">
            <span>
              Place: {payload.declaration.place || '__________'}
              <br />
              Date: {today()}
            </span>
            <span>({basics.fullName || 'Signature'})</span>
          </div>
        </section>
      )}
    </div>
  )
}

function languageLine(item: ResumeItem): string {
  const abilities = list(item.abilities)
  const extra = [text(item.level), abilities.join(', ')].filter(Boolean).join('; ')
  return extra ? `${text(item.title)} (${extra})` : text(item.title)
}

function today(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`
}
