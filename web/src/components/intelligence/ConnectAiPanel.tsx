import { useEffect, useState } from 'react'
import { createMcpKey, listMcpKeys, MCP_URL, revokeMcpKey, type McpKey } from '../../api/resumeApi'

/**
 * Connect the person's own AI (Claude Code, Cursor...) to their resumes through the
 * MCP server. A key is shown once; only its first characters are kept on screen after.
 */
export function ConnectAiPanel({ onStatus }: { onStatus: (msg: string) => void }) {
  const [keys, setKeys] = useState<McpKey[] | null>(null)
  const [name, setName] = useState('Claude Code')
  const [fresh, setFresh] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    listMcpKeys()
      .then(setKeys)
      .catch(() => setKeys([]))
  }, [])

  const command = (key: string) =>
    `claude mcp add --transport http resume-builder ${MCP_URL} --header "Authorization: Bearer ${key}"`

  async function make() {
    setBusy(true)
    try {
      const made = await createMcpKey(name)
      setFresh(made.key)
      setKeys(await listMcpKeys())
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Could not make a key')
    } finally {
      setBusy(false)
    }
  }

  async function cancel(id: string) {
    setBusy(true)
    try {
      await revokeMcpKey(id)
      setKeys(await listMcpKeys())
      onStatus('Key cancelled. Anything using it stops working now.')
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Could not cancel the key')
    } finally {
      setBusy(false)
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      onStatus('Copied.')
    } catch {
      onStatus('Select the text and copy it.')
    }
  }

  return (
    <details className="intel-section connect-ai">
      <summary>Use with your own AI (Claude Code, Cursor)</summary>
      <p className="muted">
        Your AI can read, edit and tailor your resumes here, and check its own work. Every change
        shows up on this page and can be undone. Make a key, then run the command it gives you.
      </p>
      {fresh ? (
        <div className="connect-ai-fresh">
          <p>
            <b>Copy this now.</b> The key is shown only once.
          </p>
          <code>{command(fresh)}</code>
          <div className="connect-ai-row">
            <button type="button" onClick={() => void copy(command(fresh))}>
              Copy command
            </button>
            <button type="button" onClick={() => setFresh(null)}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <div className="connect-ai-row">
          <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} aria-label="Key name" />
          <button type="button" disabled={busy} onClick={() => void make()}>
            Make a key
          </button>
        </div>
      )}
      {keys && keys.length > 0 && (
        <ul className="connect-ai-keys">
          {keys.map((k) => (
            <li key={k.id}>
              <span>
                <b>{k.name}</b> <span className="muted">{k.prefix}… · {k.lastUsedAt ? `last used ${new Date(k.lastUsedAt).toLocaleDateString()}` : 'not used yet'}</span>
              </span>
              <button type="button" className="pe-link-button" disabled={busy} onClick={() => void cancel(k.id)}>
                Cancel key
              </button>
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}
