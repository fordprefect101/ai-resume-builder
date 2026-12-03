import { Fragment, type ReactNode } from 'react'
import type { ResumeItem, ResumePayload, ResumeProject } from '../../types/resume'
import { activeProjects, activeVariantView } from '../../types/resume'
import { orderSections, templateById } from '../../templates/templates'
import { Editable } from '../../editor/Editable'
import type { PageEditing } from '../../editor/editing'
import { escapePlain } from '../../editor/marks'
import { Marked } from '../../editor/Marked'
import { PointList } from '../../editor/PointList'
import { POINT_SECTIONS } from '../../editor/points'

type Props = {
  payload: ResumePayload
  variantId?: string | null
  /** When given (and no variant is shown), text can be typed on the page. */
  editing?: PageEditing
}

type Ctx = { payload: ResumePayload; editing?: PageEditing; section: string; item: ResumeItem }

/** One plain field of an entry: text when read-only, a typing box when editable. */
function Field({ ctx, field, label }: { ctx: Ctx; field: string; label: string }) {
  const value = text(ctx.item[field])
  if (!ctx.editing) return value ? <>{value}</> : null
  const { editing, section, item } = ctx
  return (
    <Editable
      value={value}
      editId={`${section}/${item.id}/f:${field}`}
      label={label}
      data={{ kind: 'field', section, item: item.id }}
      onChange={(next) => editing.setField(section, item.id, field, next)}
    />
  )
}

/** Fields shown in one line with " · " between them. */
function Joined({ ctx, fields }: { ctx: Ctx; fields: Array<[string, string]> }) {
  const parts = ctx.editing ? fields : fields.filter(([field]) => text(ctx.item[field]))
  if (parts.length === 0) return null
  return (
    <span className={ctx.editing ? 'pe-joined' : undefined}>
      {parts.map(([field, label], index) => (
        <Fragment key={field}>
          {index > 0 && <span className="pe-sep"> · </span>}
          <Field ctx={ctx} field={field} label={label} />
        </Fragment>
      ))}
    </span>
  )
}

function Description({ ctx }: { ctx: Ctx }) {
  if (!ctx.editing && !text(ctx.item.description)) return null
  return (
    <p className="resume-item-description">
      <Field ctx={ctx} field="description" label="Description" />
    </p>
  )
}

function Points({ ctx, projectId = null, fallback }: { ctx: Ctx; projectId?: string | null; fallback: string[] }) {
  return (
    <PointList
      payload={ctx.payload}
      pointsKey={{ section: ctx.section, itemId: ctx.item.id, projectId }}
      fallback={fallback}
      editing={ctx.editing}
    />
  )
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
  primary: ReactNode
  secondary?: ReactNode
  meta?: ReactNode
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

function Dates({ ctx }: { ctx: Ctx }) {
  if (!ctx.editing) return dateRange(ctx.item) || null
  return (
    <span className="pe-joined">
      <Field ctx={ctx} field="startDate" label="Start date" />
      <span className="pe-sep"> – </span>
      <Field ctx={ctx} field="endDate" label="End date" />
    </span>
  )
}

/**
 * A project done inside a job. A project with no points yet is left off the paper,
 * so there is never a heading with nothing under it. Keys are positions, not text,
 * because two points can repeat.
 */
function ProjectView({ ctx, project }: { ctx: Ctx; project: ResumeProject }) {
  const points = list(project.bullets)
  if (points.length === 0 && !ctx.editing) return null
  const technologies = list(project.technologies)

  return (
    <div className="resume-project">
      <h3 className="resume-project-heading">
        <strong>{project.name || 'Untitled project'}</strong>
        {technologies.length > 0 && <span>{technologies.join(' · ')}</span>}
      </h3>
      <Points ctx={ctx} projectId={project.id} fallback={points} />
    </div>
  )
}

function ResumeItemView({ ctx }: { ctx: Ctx }) {
  const { section, item, editing } = ctx
  const bullets = list(item.bullets)
  const article = (children: ReactNode) => (
    <article
      className={`resume-item${editing ? ' pe-item' : ''}`}
      data-pe-section={editing ? section : undefined}
      data-pe-item={editing ? item.id : undefined}
    >
      {children}
    </article>
  )

  if (section === 'experience') {
    return article(
      <>
        <ItemHeader
          primary={<Field ctx={ctx} field="title" label="Job title" />}
          secondary={<Joined ctx={ctx} fields={[['company', 'Company'], ['location', 'Location']]} />}
          meta={<Dates ctx={ctx} />}
        />
        <Points ctx={ctx} fallback={bullets} />
        {activeProjects(item).map((project) => (
          <ProjectView key={project.id} ctx={ctx} project={project} />
        ))}
      </>
    )
  }

  if (section === 'projects') {
    const technologies = list(item.technologies)
    return article(
      <>
        <ItemHeader
          primary={<Field ctx={ctx} field="name" label="Project name" />}
          secondary={technologies.join(' · ')}
        />
        <Description ctx={ctx} />
        <Points ctx={ctx} fallback={bullets} />
      </>
    )
  }

  if (section === 'education') {
    return article(
      <ItemHeader
        primary={<Field ctx={ctx} field="degree" label="Degree" />}
        secondary={
          <Joined
            ctx={ctx}
            fields={[['institution', 'School or college'], ['location', 'Location'], ['score', 'Score']]}
          />
        }
        meta={<Dates ctx={ctx} />}
      />
    )
  }

  if (section === 'achievements') {
    return article(
      <>
        <ItemHeader
          primary={<Field ctx={ctx} field="title" label="Achievement" />}
          meta={<Field ctx={ctx} field="date" label="Date" />}
        />
        <Description ctx={ctx} />
      </>
    )
  }

  // Certifications, volunteering, publications and any custom section.
  const primaryField = ['role', 'title', 'name'].find((f) => text(item[f])) ?? 'title'
  const secondary = (['organization', 'issuer', 'venue', 'authors'] as const)
    .filter((f) => text(item[f]))
    .map((f): [string, string] => [f, f[0].toUpperCase() + f.slice(1)])
  const dated = text(item.date) || !text(item.startDate)
  return article(
    <>
      <ItemHeader
        primary={<Field ctx={ctx} field={primaryField} label="Title" />}
        secondary={secondary.length > 0 ? <Joined ctx={ctx} fields={secondary} /> : undefined}
        meta={dated ? <Field ctx={ctx} field="date" label="Date" /> : <Dates ctx={ctx} />}
      />
      <Description ctx={ctx} />
      {(POINT_SECTIONS.has(section) || bullets.length > 0) && (
        <Points ctx={ctx} fallback={bullets} />
      )}
    </>
  )
}

export function ResumePreview({ payload, variantId = null, editing: editingProp }: Props) {
  const { basics, skills, sections } = payload.inventory
  const view = activeVariantView(payload, variantId)
  // A variant is a saved tailored copy; it is shown read-only.
  const editing = variantId ? undefined : editingProp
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
  const skillsBlock = (skills.length > 0 || editing) && (
    <section className={`resume-section${skills.length ? '' : ' pe-empty-block'}`}>
      <h2>Skills</h2>
      <p>
        {editing ? (
          <Editable
            value={skills.join(' · ')}
            editId="skills"
            label="Skills, separated by ·  or commas"
            data={{ kind: 'skills' }}
            onChange={(next) =>
              editing.setSkills(next.split(/\s*[·,;]\s*/).map((s) => s.trim()).filter(Boolean))
            }
          />
        ) : (
          skills.join(' · ')
        )}
      </p>
    </section>
  )

  const sidebar = template.sidebar ?? []
  const summaryMarked = payload.resume.summaryMarks && !variantId
    ? summary ?? ''
    : escapePlain(summary ?? '')
  const summaryBlock = (
    <section className={`resume-section${summary ? '' : ' pe-empty-block'}`}>
      <h2>{template.summaryLabel}</h2>
      <p>
        {editing ? (
          <Editable
            rich
            value={summaryMarked}
            editId="summary"
            label="Summary"
            placeholder="Two or three lines: who you are and what you are best at"
            data={{ kind: 'summary' }}
            onChange={(next) => editing.setSummary(next)}
          />
        ) : (
          <Marked text={summaryMarked} />
        )}
      </p>
    </section>
  )
  const renderSection = (sectionKey: string) => {

        const section = sections[sectionKey]
        if (!section) return null
        const visible = new Set(includedIds[sectionKey] ?? [])
        const items = section.items.filter((item) => visible.has(item.id))
        if (items.length === 0) return null
        const ownTitle = !template.sectionTitles?.[sectionKey]
        const heading =
          editing && ownTitle ? (
            <Editable
              value={section.title}
              editId={`title:${sectionKey}`}
              label="Section title"
              data={{ kind: 'title', section: sectionKey }}
              onChange={(next) => next && editing.setSectionTitle(sectionKey, next)}
            />
          ) : (
            template.sectionTitles?.[sectionKey] ?? section.title
          )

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
          <section className="resume-section" key={sectionKey} data-pe-section-block={sectionKey}>
            <h2>{heading}</h2>
            {items.map((item) => (
              <ResumeItemView
                key={item.id}
                ctx={{ payload, editing, section: sectionKey, item }}
              />
            ))}
          </section>
        )
      }

  return (
    <div
      className={`resume-paper tpl-${template.id}${editing ? ' pe-page' : ''}`}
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

      {(summary || editing) && !sidebar.length && summaryBlock}

      {template.skillsPosition === 'top' && !template.sidebar?.includes('skills') && skillsBlock}

      {sidebar.length > 0 ? (
        <div className="resume-columns">
          <aside className="resume-aside">
            {sidebar.includes('skills') && skillsBlock}
            {sectionOrder.filter((key) => sidebar.includes(key)).map(renderSection)}
          </aside>
          <div className="resume-main">
            {(summary || editing) && summaryBlock}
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
