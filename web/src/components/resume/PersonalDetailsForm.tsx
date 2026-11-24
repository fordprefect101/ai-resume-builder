import { useState, type FormEvent } from 'react'
import type { ResumePayload } from '../../types/resume'

const DEFAULT_DECLARATION =
  'I hereby declare that the information given above is true to the best of my knowledge and belief.'

const FIELDS = [
  ['dateOfBirth', 'Date of birth', 'DD/MM/YYYY'],
  ['fatherName', "Father's or guardian's name", ''],
  ['gender', 'Gender', ''],
  ['maritalStatus', 'Marital status', ''],
  ['nationality', 'Nationality', 'Indian'],
] as const

type Props = {
  payload: ResumePayload
  disabled: boolean
  onSave: (
    personalDetails: Record<string, string>,
    declaration: { include: boolean; text: string; place: string }
  ) => Promise<void>
}

/** Only for government and biodata-style templates. Every field is optional. */
export function PersonalDetailsForm({ payload, disabled, onSave }: Props) {
  const saved = payload.personalDetails ?? {}
  const [details, setDetails] = useState<Record<string, string>>(() =>
    Object.fromEntries(FIELDS.map(([key]) => [key, saved[key] ?? '']))
  )
  const [include, setInclude] = useState(payload.declaration?.include ?? true)
  const [text, setText] = useState(payload.declaration?.text || DEFAULT_DECLARATION)
  const [place, setPlace] = useState(payload.declaration?.place ?? '')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await onSave(details, { include, text, place })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="personal-details-form" onSubmit={submit}>
      <h3>Government job details</h3>
      <p className="contact-hint">
        Only this template prints these. Leave out anything the job doesn't ask for.
        They are never sent to the AI.
      </p>
      {FIELDS.map(([key, label, placeholder]) => (
        <label key={key}>
          {label}
          <input
            value={details[key]}
            placeholder={placeholder}
            disabled={disabled}
            onChange={(event) => setDetails({ ...details, [key]: event.target.value })}
          />
        </label>
      ))}
      <label className="personal-details-check">
        <input
          type="checkbox"
          checked={include}
          disabled={disabled}
          onChange={(event) => setInclude(event.target.checked)}
        />
        Add the declaration at the end
      </label>
      {include && (
        <>
          <label>
            Declaration
            <textarea value={text} rows={3} disabled={disabled} onChange={(event) => setText(event.target.value)} />
          </label>
          <label>
            Place
            <input value={place} placeholder="e.g. Jaipur" disabled={disabled} onChange={(event) => setPlace(event.target.value)} />
          </label>
        </>
      )}
      <button className="primary-action" type="submit" disabled={disabled || busy}>
        {busy ? 'Saving…' : 'Save details'}
      </button>
    </form>
  )
}
