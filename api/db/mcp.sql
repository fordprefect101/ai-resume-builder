-- Keys a person makes to connect their own AI (Claude Code, Cursor...) to their
-- resumes through the MCP server. Only a hash of the key is stored, and the key is shown
-- once. A revoked key stops working at once.
CREATE TABLE IF NOT EXISTS mcp_keys (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS mcp_keys_user_idx ON mcp_keys (user_id);
