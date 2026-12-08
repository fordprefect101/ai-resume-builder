import { Fragment, type ReactNode } from 'react'
import type { ResumeItem, ResumePayload, ResumeProject } from '../../types/resume'
import { activeProjects, activeVariantView } from '../../types/resume'
import { templateById } from '../../templates/templates'
import { blockTitle, isCustomSection, moveInList, pageBlocks } from '../../editor/blocks'
import { bleedOf, designOf, pageKnobs, paperStyle, printPageCss } from '../../editor/design'
import { DEFAULT_SIDEBAR, lookOf } from '../../templates/looks'
import { ChipList } from '../../editor/ChipList'
import { Editable } from '../../editor/Editable'
import type { PageEditing } from '../../editor/editing'
import { HeaderEditor } from '../../editor/HeaderEditor'
import { escapePlain } from '../../editor/marks'
import { Marked } from '../../editor/Marked'
import { Gutter, Sortable, type MenuItem } from '../../editor/Menu'
import { PointList } from '../../editor/PointList'
import { POINT_SECTIONS } from '../../editor/points'
import { AddEntry } from '../../editor/AddEntry'
import { SkillsEditor, SkillsText } from '../../editor/SkillsBlock'
import { SortList } from '../../editor/sort'

type Props = {
  payload: ResumePayload
  variantId?: string | null
  /** When given (and no variant is shown), text can be typed on the page. */
  editing?: PageEditing
  /** A small picture (look gallery): adds no print rules of its own. */
  thumbnail?: boolean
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
  return Array.isArray(value) ? value.map((item) => String(item)).filter(Boolean) : []
}

function dateRange(item: ResumeItem): string {
  return [text(item.startDate), text(item.endDate)].filter(Boolean).join(' – ')
}

function ItemHeader({ primary, secondary, meta }: { primary: ReactNode; secondary?: ReactNode; meta?: ReactNode }) {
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
      <Field ctx={ctx} field="endDate" label="End date or Present" />
    </span>
  )
}

/** Technologies of a project, "React · FastAPI"; chips you can change on the page. */
function Technologies({ ctx, project }: { ctx: Ctx; project?: ResumeProject }) {
  const values = list(project ? project.technologies : ctx.item.technologies)
  const { editing, section, item } = ctx
  if (!editing) return values.length ? <span>{values.join(' · ')}</span> : null
  return (
    <span className="pe-tech">
      <ChipList
        noun="technology"
        idPrefix={`${section}/${item.id}/${project?.id ?? ''}/tech`}
        values={values}
        onChange={(next) =>
          project
            ? editing.setProjectField(section, item.id, project.id, 'technologies', next)
            : editing.setList(section, item.id, 'technologies', next)
        }
      />
    </span>
  )
}

/**
 * A project done inside a job. A project with no points yet is left off the paper,
 * so there is never a heading with nothing under it.
 */
function ProjectView({ ctx, project }: { ctx: Ctx; project: ResumeProject }) {
  const points = list(project.bullets)
  if (points.length === 0 && !ctx.editing) return null
  const { editing, section, item } = ctx
  return (
    <div className="resume-project">
      <h3 className="resume-project-heading">
        <strong>
          {editing ? (
            <Editable
              value={project.name}
              editId={`${section}/${item.id}/p:${project.id}/name`}
              label="Project name"
              data={{ kind: 'field' }}
              onChange={(name) => name.trim() && editing.setProjectField(section, item.id, project.id, 'name', name)}
            />
          ) : (
            project.name || 'Untitled project'
          )}
        </strong>
        <Technologies ctx={ctx} project={project} />
      </h3>
      <Points ctx={ctx} projectId={project.id} fallback={points} />
    </div>
  )
}

function ItemBody({ ctx }: { ctx: Ctx }) {
  const { section, item } = ctx
  const bullets = list(item.bullets)

  if (section === 'experience') {
    return (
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
    const dated = Boolean(ctx.editing || dateRange(item))
    return (
      <>
        <ItemHeader
          primary={<Field ctx={ctx} field="name" label="Project name" />}
          secondary={<Technologies ctx={ctx} />}
          meta={dated ? <Dates ctx={ctx} /> : undefined}
        />
        <Description ctx={ctx} />
        <Points ctx={ctx} fallback={bullets} />
      </>
    )
  }

  if (section === 'education') {
    return (
      <ItemHeader
        primary={<Field ctx={ctx} field="degree" label="Degree" />}
        secondary={
          <Joined ctx={ctx} fields={[['institution', 'School or college'], ['location', 'Location'], ['score', 'Score']]} />
        }
        meta={<Dates ctx={ctx} />}
      />
    )
  }

  if (section === 'achievements') {
    return (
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
  return (
    <>
      <ItemHeader
        primary={<Field ctx={ctx} field={primaryField} label="Title" />}
        secondary={secondary.length > 0 ? <Joined ctx={ctx} fields={secondary} /> : undefined}
        meta={dated ? <Field ctx={ctx} field="date" label="Date" /> : <Dates ctx={ctx} />}
      />
      <Description ctx={ctx} />
      {(POINT_SECTIONS.has(section) || bullets.length > 0) && <Points ctx={ctx} fallback={bullets} />}
    </>
  )
}

function EntryView({ ctx, index, count }: { ctx: Ctx; index: number; count: number }) {
  const { section, item, editing } = ctx
  if (!editing) {
    return (
      <article className="resume-item" data-section={section}>
        <ItemBody ctx={ctx} />
      </article>
    )
  }
  const menu: MenuItem[] = [
    { label: 'Move up', disabled: index === 0, onSelect: () => editing.moveItem(section, item.id, -1) },
    { label: 'Move down', disabled: index === count - 1, onSelect: () => editing.moveItem(section, item.id, 1) },
    { label: 'Duplicate', onSelect: () => void editing.act({ type: 'duplicate_item', section, itemId: item.id }) },
    'sep',
    {
      label: 'Remove from this resume',
      onSelect: () => void editing.act({ type: 'remove_item', section, itemId: item.id }),
    },
    {
      label: 'Delete for good…',
      danger: true,
      confirm: 'Delete this whole entry for good? It leaves your master resume too.',
      onSelect: () => void editing.act({ type: 'delete_item', section, itemId: item.id }),
    },
  ]
  return (
    <Sortable id={`entry:${item.id}`}>
      {({ setNodeRef, style, handleProps }) => (
        <article
          ref={setNodeRef}
          style={style}
          className="resume-item pe-item pe-hoverable"
          data-pe-section={section}
          data-pe-item={item.id}
        >
          <Gutter
            className="pe-gutter-entry"
            handleProps={handleProps}
            dragLabel="Move entry"
            menuLabel="More for this entry"
            menu={menu}
          />
          <ItemBody ctx={ctx} />
        </article>
      )}
    </Sortable>
  )
}

export function ResumePreview({ payload, variantId = null, editing: editingProp, thumbnail = false }: Props) {
  const { basics, sections } = payload.inventory
  const view = activeVariantView(payload, variantId)
  // A variant is a saved tailored copy; it is shown read-only.
  const editing = variantId ? undefined : editingProp
  const { includedIds, summary } = view
  const template = templateById(payload.templateId)
  const design = designOf(payload)
  const knobs = pageKnobs(payload, design)
  const own = !variantId
  const order = pageBlocks(payload, template, view.sectionOrder, own)
  const hidden = new Set(own ? payload.resume.hiddenBlocks ?? [] : [])
  const title = 'title' in view ? view.title : payload.resume.title
  const contact = [basics.email, basics.phone, basics.location].filter(Boolean)
  const personal = payload.personalDetails ?? {}
  const personalRows = (
    [
      ['Date of birth', personal.dateOfBirth],
      ["Father's name", personal.fatherName],
      ['Gender', personal.gender],
      ['Marital status', personal.maritalStatus],
      ['Nationality', personal.nationality],
    ] as Array<[string, string | undefined]>
  ).filter((row): row is [string, string] => Boolean(row[1]))

  const summaryMarked = payload.resume.summaryMarks && !variantId ? summary ?? '' : escapePlain(summary ?? '')

  /** Which blocks print: shown, and with something in them (editing also shows empty summary/skills). */
  const visible = order.filter((key) => {
    if (hidden.has(key)) return false
    if (key === 'summary') return Boolean(summary) || Boolean(editing)
    if (key === 'skills') return payload.inventory.skills.length > 0 || Boolean(editing)
    const section = sections[key]
    if (!section) return false
    const shown = new Set(includedIds[key] ?? [])
    return section.items.some((item) => shown.has(item.id))
  })

  const heading = (key: string) =>
    editing ? (
      <Editable
        value={blockTitle(payload, template, key)}
        editId={`title:${key}`}
        label="Section heading"
        data={{ kind: 'title', section: key }}
        onChange={(next) => editing.setBlockTitle(key, next)}
      />
    ) : (
      blockTitle(payload, template, key)
    )

  const blockBody = (key: string): ReactNode => {
    if (key === 'summary') {
      return (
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
      )
    }
    if (key === 'skills') {
      return editing ? (
        <SkillsEditor payload={payload} editing={editing} />
      ) : (
        <SkillsText payload={payload} style={knobs.skills} />
      )
    }
    const section = sections[key]
    const shown = new Set(includedIds[key] ?? [])
    const items = section.items.filter((item) => shown.has(item.id))
    if (key === 'languages' && !editing) {
      return <p>{items.map((item) => languageLine(item)).join(' · ')}</p>
    }
    const entries = items.map((item, index) => (
      <EntryView key={item.id} ctx={{ payload, editing, section: key, item }} index={index} count={items.length} />
    ))
    if (!editing) return entries
    const ids = items.map((item) => `entry:${item.id}`)
    return (
      <>
        <SortList
          ids={ids}
          onMove={(from, to) => {
            const all = section.items.map((i) => i.id)
            const next = moveInList(all, all.indexOf(items[from].id), all.indexOf(items[to].id))
            editing.reorderItems(key, next)
          }}
        >
          {entries}
        </SortList>
        <AddEntry section={key} editing={editing} />
      </>
    )
  }

  const blockMenu = (key: string, column: string[]): MenuItem[] => {
    if (!editing) return []
    const at = column.indexOf(key)
    const move = (to: number) => {
      const target = column[to]
      editing.setBlockOrder(moveInList(order, order.indexOf(key), order.indexOf(target)))
    }
    const items: MenuItem[] = [
      { label: 'Move up', disabled: at <= 0, onSelect: () => move(at - 1) },
      { label: 'Move down', disabled: at >= column.length - 1, onSelect: () => move(at + 1) },
      {
        label: 'Rename',
        onSelect: () => {
          const el = document.querySelector<HTMLElement>(`[data-edit-id="${CSS.escape(`title:${key}`)}"]`)
          el?.focus()
          if (el) window.getSelection()?.selectAllChildren(el)
        },
      },
      'sep',
      { label: 'Hide from this resume', onSelect: () => editing.hideBlock(key, true) },
    ]
    if (isCustomSection(key)) {
      items.push({
        label: 'Delete section…',
        danger: true,
        confirm: 'Delete this section and everything in it for good?',
        onSelect: () => void editing.act({ type: 'delete_section', section: key }),
      })
    }
    return items
  }

  const renderBlock = (key: string, column: string[]) => {
    const empty =
      (key === 'summary' && !summary) || (key === 'skills' && payload.inventory.skills.length === 0)
    const className = `resume-section${empty ? ' pe-empty-block' : ''}${key === 'skills' ? ' resume-skills' : ''}`
    if (!editing) {
      return (
        <section className={className} key={key}>
          <h2>{heading(key)}</h2>
          {blockBody(key)}
        </section>
      )
    }
    return (
      <Sortable key={key} id={`block:${key}`}>
        {({ setNodeRef, style, handleProps }) => (
          <section
            ref={setNodeRef}
            style={style}
            className={`${className} pe-block pe-hoverable`}
            data-pe-section-block={key}
          >
            <Gutter
              className="pe-gutter-block"
              handleProps={handleProps}
              dragLabel={`Move ${blockTitle(payload, template, key)}`}
              menuLabel={`More for ${blockTitle(payload, template, key)}`}
              menu={blockMenu(key, column)}
            />
            <h2>{heading(key)}</h2>
            {blockBody(key)}
          </section>
        )}
      </Sortable>
    )
  }

  const renderColumn = (keys: string[]) => {
    if (!editing) return keys.map((key) => renderBlock(key, keys))
    return (
      <SortList
        ids={keys.map((key) => `block:${key}`)}
        onMove={(from, to) =>
          editing.setBlockOrder(moveInList(order, order.indexOf(keys[from]), order.indexOf(keys[to])))
        }
      >
        {keys.map((key) => renderBlock(key, keys))}
      </SortList>
    )
  }

  const { style: paperCss, data: paperData } = paperStyle(design, knobs)
  const side = knobs.body === 'sidebar-left' ? 'left' : knobs.body === 'sidebar-right' ? 'right' : null
  const sidebar = side ? lookOf(payload, design.look ?? null).sidebar ?? DEFAULT_SIDEBAR : []
  const asideKeys = visible.filter((key) => sidebar.includes(key))
  const mainKeys = visible.filter((key) => !sidebar.includes(key))
  // A short line under the name, from the person's own words: the resume's title, else
  // their latest job title. Only looks with a headline header show it.
  const latestJob = (sections.experience?.items ?? []).find((item) => (includedIds.experience ?? []).includes(item.id))
  const headline =
    knobs.header === 'headline'
      ? (title && title !== 'General Resume' ? title : '') || text(latestJob?.title) || undefined
      : undefined
  const header = editing ? (
    <HeaderEditor
      payload={payload}
      editing={editing}
      title={title && title !== 'General Resume' && knobs.header !== 'headline' ? title : undefined}
      headline={headline}
    />
  ) : (
    <header className="resume-header">
      <h1>{basics.fullName || 'Your Name'}</h1>
      {headline && <p className="resume-headline">{headline}</p>}
      {title && title !== 'General Resume' && !headline && <p className="resume-variant-title">{title}</p>}
      {contact.length > 0 && (
        <p className="resume-contact">
          {contact.map((value, index) => (
            <span key={value}>
              {index > 0 && <span className="resume-sep"> · </span>}
              {breakable(String(value))}
            </span>
          ))}
        </p>
      )}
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
  )
  const headerInSide = Boolean(side) && knobs.header === 'sidebar'
  const aside = (
    <aside className="resume-aside">
      {headerInSide && header}
      {renderColumn(asideKeys)}
    </aside>
  )
  const main = <div className="resume-main">{renderColumn(mainKeys)}</div>

  return (
    <div
      className={`resume-paper${editing ? ' pe-page' : ''}`}
      data-template={template.id}
      data-look={lookOf(payload, design.look ?? null).id}
      aria-label="Live resume preview"
      style={paperCss}
      {...paperData}
    >
      {!thumbnail && <style>{`@media print { ${printPageCss(design, Boolean(bleedOf(knobs)))} }`}</style>}
      {!headerInSide && header}

      {side && (asideKeys.length > 0 || headerInSide) ? (
        // A side column on the right comes after the main story in reading order too.
        <div className="resume-columns" data-side={side}>
          {side === 'right' ? (
            <>
              {main}
              {aside}
            </>
          ) : (
            <>
              {aside}
              {main}
            </>
          )}
        </div>
      ) : (
        renderColumn(mainKeys)
      )}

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

/** An email may wrap after the @ in a narrow column, never in the middle of a word. */
function breakable(value: string): ReactNode {
  const at = value.indexOf('@')
  if (at < 0) return value
  return (
    <>
      {value.slice(0, at + 1)}
      <wbr />
      {value.slice(at + 1)}
    </>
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
