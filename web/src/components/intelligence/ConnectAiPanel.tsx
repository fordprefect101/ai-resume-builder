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
      onStatus('Copied. Paste it in your terminal, nowhere else.')
    } catch {
      onStatus('Select the text and copy it.')
    }
  }

  return (
    <div className="connect-ai">
      <div className="connect-ai-step">
        <span className="pe-step-label">01 name a key</span>
        {fresh ? (
          <p className="connect-ai-made">Key made. Copy the command below now: it is shown only once.</p>
        ) : (
          <div className="connect-ai-row">
            <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} aria-label="Key name" />
            <button type="button" className="pe-key-ink" disabled={busy} onClick={() => void make()}>
              make key
            </button>
          </div>
        )}
      </div>

      <div className="connect-ai-step">
        <span className="pe-step-label">02 run it in your terminal</span>
        <div className="connect-ai-screen">
          <code>
            <span className="connect-ai-dim">$</span> claude mcp add --transport http resume-builder {MCP_URL} --header
            &quot;Authorization: Bearer <span className="connect-ai-key">{fresh ?? 'rbk_••••'}</span>&quot;
          </code>
          <div className="connect-ai-screen-foot">
            <span>■ shown once · never paste it in a chat</span>
            {fresh && (
              <>
                <button type="button" onClick={() => void copy(command(fresh))}>
                  copy
                </button>
                <button type="button" onClick={() => setFresh(null)}>
                  done
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="connect-ai-step">
        <span className="pe-step-label">03 your keys</span>
        {keys && keys.length === 0 && <p className="connect-ai-none">No keys yet.</p>}
        {keys && keys.length > 0 && (
          <ul className="connect-ai-keys">
            {keys.map((k) => (
              <li key={k.id}>
                <span>
                  {k.name}
                  <small>
                    {k.prefix}… · {k.lastUsedAt ? `used ${new Date(k.lastUsedAt).toLocaleDateString()}` : 'not used yet'}
                  </small>
                </span>
                <button type="button" disabled={busy} onClick={() => void cancel(k.id)}>
                  cancel key
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
