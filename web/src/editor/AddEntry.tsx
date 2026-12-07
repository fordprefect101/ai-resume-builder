import { useState } from 'react'
import type { PageEditing } from './editing'
import { newEntryFields } from './points'

const ENTRY_NOUN: Record<string, string> = {
  experience: 'job',
  projects: 'project',
  education: 'course',
  achievements: 'achievement',
  certifications: 'certificate',
  volunteering: 'role',
  publications: 'publication',
  languages: 'language',
}

function entryNoun(section: string): string {
  return ENTRY_NOUN[section] ?? 'entry'
}

/** "+ Add a job" at the end of a section: a short form right there on the page. */
export function AddEntry({
  section,
  editing,
  onDone,
  startOpen = false,
}: {
  section: string
  editing: PageEditing
  onDone?: () => void
  startOpen?: boolean
}) {
  const [open, setOpen] = useState(startOpen)
  const [fields, setFields] = useState<Record<string, string>>({})
  const wanted = newEntryFields(section)
  if (!open) {
    return (
      <div className="pe-add-row">
        <button type="button" className="pe-add-inline pe-add-entry" onClick={() => setOpen(true)}>
          + Add a {entryNoun(section)}
        </button>
      </div>
    )
  }
  return (
    <form
      className="pe-add-form pe-add-form-page"
      onSubmit={(event) => {
        event.preventDefault()
        const values = Object.fromEntries(wanted.map(([f]) => [f, (fields[f] ?? '').trim()]))
        if (Object.values(values).some((v) => !v)) return
        setOpen(false)
        setFields({})
        onDone?.()
        void editing.addEntry(section, values)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false)
      }}
    >
      {wanted.map(([field, label], n) => (
        <input
          key={field}
          aria-label={label}
          placeholder={label}
          autoFocus={n === 0}
          required
          value={fields[field] ?? ''}
          onChange={(event) => setFields((current) => ({ ...current, [field]: event.target.value }))}
        />
      ))}
      <span className="pe-inline-confirm">
        <button type="submit" className="pe-primary">
          Add
        </button>
        <button type="button" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </span>
    </form>
  )
}
