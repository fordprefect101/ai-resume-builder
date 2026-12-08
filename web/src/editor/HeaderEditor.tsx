import { Fragment, useEffect, useRef, useState } from 'react'
import type { ResumePayload } from '../types/resume'
import { Editable } from './Editable'
import type { Link, PageEditing } from './editing'

const CONTACT: Array<['email' | 'phone' | 'location', string]> = [
  ['email', 'Email'],
  ['phone', 'Phone'],
  ['location', 'City, country'],
]

/** Small form for one link: what it says and where it goes. */
function LinkForm({
  link,
  onSave,
  onRemove,
  onClose,
}: {
  link: Link
  onSave: (link: Link) => void
  onRemove?: () => void
  onClose: () => void
}) {
  const [label, setLabel] = useState(link.label)
  const [url, setUrl] = useState(link.url)
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [onClose])
  return (
    <form
      ref={ref}
      className="pe-link-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (label.trim() && url.trim()) onSave({ label: label.trim(), url: url.trim() })
        onClose()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose()
      }}
    >
      <label>
        <span>Shows as</span>
        <input autoFocus value={label} placeholder="GitHub" onChange={(e) => setLabel(e.target.value)} />
      </label>
      <label>
        <span>Goes to</span>
        <input value={url} placeholder="github.com/you" onChange={(e) => setUrl(e.target.value)} />
      </label>
      <span className="pe-link-form-row">
        {onRemove && (
          <button type="button" className="pe-danger" onClick={onRemove}>
            Remove link
          </button>
        )}
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="pe-primary">
          Done
        </button>
      </span>
    </form>
  )
}

/**
 * Name, contact details and links, typed straight on the page. Empty contact
 * fields and "+ Link" show only while the pointer is over the header.
 */
export function HeaderEditor({
  payload,
  editing,
  title,
  headline,
}: {
  payload: ResumePayload
  editing: PageEditing
  title?: string
  /** Shown under the name by looks with a headline header (the latest job title). */
  headline?: string
}) {
  const basics = payload.inventory.basics
  const links = basics.links ?? []
  const [open, setOpen] = useState<number | 'new' | null>(null)

  return (
    <header className="resume-header pe-header">
      <h1>
        <Editable
          value={basics.fullName}
          editId="basics/fullName"
          label="Your name"
          placeholder="Your name"
          data={{ kind: 'field' }}
          onChange={(v) => v.trim() && editing.setBasic('fullName', v)}
        />
      </h1>
      {headline && <p className="resume-headline">{headline}</p>}
      {title && <p className="resume-variant-title">{title}</p>}
      <p className="pe-joined resume-contact">
        {CONTACT.map(([field, label], index) => (
          <Fragment key={field}>
            {index > 0 && <span className="pe-sep"> · </span>}
            <Editable
              value={basics[field] ?? ''}
              editId={`basics/${field}`}
              label={label}
              data={{ kind: 'field' }}
              onChange={(v) => editing.setBasic(field, v)}
            />
          </Fragment>
        ))}
      </p>
      <nav aria-label="Profile links" className="pe-links">
        {links.map((link, index) => (
          <span key={`${link.label}-${index}`} className="pe-link-wrap">
            {/* A real link, so the PDF keeps it clickable; on the page a click edits it. */}
            <a
              href={link.url}
              className="pe-link-chip"
              title={`${link.url} (click to change)`}
              onClick={(event) => {
                event.preventDefault()
                setOpen(index)
              }}
            >
              {link.label || link.url}
            </a>
            {open === index && (
              <LinkForm
                link={link}
                onClose={() => setOpen(null)}
                onSave={(next) => editing.setLinks(links.map((l, i) => (i === index ? next : l)))}
                onRemove={() => {
                  setOpen(null)
                  editing.setLinks(links.filter((_, i) => i !== index))
                }}
              />
            )}
          </span>
        ))}
        <span className="pe-link-wrap">
          <button type="button" className="pe-add-inline pe-link-add" onClick={() => setOpen('new')}>
            + Link
          </button>
          {open === 'new' && (
            <LinkForm
              link={{ label: '', url: '' }}
              onClose={() => setOpen(null)}
              onSave={(next) => editing.setLinks([...links, next])}
            />
          )}
        </span>
      </nav>
    </header>
  )
}
