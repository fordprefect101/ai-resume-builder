-- First-party usage events. Never holds resume text or contact details: only a random
-- browser id, the account id when logged in, the event name and a few small numbers.
CREATE TABLE IF NOT EXISTS events (
  id BIGSERIAL PRIMARY KEY,
  visitor TEXT NOT NULL,
  user_id UUID,
  name TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  props JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS events_name_at ON events (name, at);

CREATE INDEX IF NOT EXISTS events_visitor_at ON events (visitor, at)
