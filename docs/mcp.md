# MCP server (connect your own AI)

The API serves an MCP server at `https://resume.ranaparth.in/api/mcp` (locally
`http://localhost:8081/mcp`). A person's own AI (Claude Code, Cursor, anything that
speaks MCP over HTTP) can read, edit, tailor and check their resumes. Code:
`api/mcp_server.py`; keys: `api/mcp_keys.py`, table `mcp_keys` (`api/db/mcp.sql`).

The server never calls an AI: the person's AI writes, the server stores and checks.

## Connect (Phase 1: personal keys)

1. Sign in on the website, open the **Tailor** tab, "Use with your own AI", **Make a key**.
2. Run the command it shows (the key is shown once):

```
claude mcp add --transport http resume-builder https://resume.ranaparth.in/api/mcp --header "Authorization: Bearer rbk_..."
```

Cancel a key from the same place; it stops working at once. Up to 10 keys.
OAuth (for claude.ai and ChatGPT connectors) is Phase 2 in `docs/MCP_PLAN.md`.

## Tools

| Tool | What it does | Changes data |
|------|--------------|--------------|
| `list_resumes` | The person's resumes (Main, open, for a job) | no |
| `get_resume` | One resume in full: every entry and point with ids and shown flags | no |
| `check_resume` | Rule checks (no AI): missing contact/summary, empty entries, long/short/weak points, unsupported claims on AI-written points | no |
| `edit_resume` | Any edit the website can make (`page_edits.EDIT_KINDS`), one Undo step per call | yes |
| `create_resume` | A new resume as a copy of another's choices, opened | yes |
| `manage_resume` | open, rename, set_main (no delete in this version) | yes |
| `set_look` | Format (or "auto") and look | yes |
| `undo` | Undo, or redo with `redo: true` (same history as the website) | yes |
| `send_feedback` | A note to the team (stored in `ai_traces`, type `mcp_feedback`) | no |

All changes go through `main._save_payload`, so versions, Undo and the several-resumes
rules (`docs/resume-payload.md` -> Several resumes) apply exactly as on the website.
Editing a resume other than the open one opens it on the website too.

## Safety

- The person comes only from the key (`KeyGate`); tools only reach that person's record.
- Keys are stored as SHA-256 hashes; 120 calls a minute per key.
- Every call is logged in `ai_traces` (type `mcp`): tool, time, ok, resume id, key id.
  Never resume text.
- `evals/run_evals.py` `test_mcp_server` checks the tool list and labels, that every
  website action has a tool, the key gate, isolation between people, that edits on a
  copy leave Main alone, and that logs hold no resume text.
