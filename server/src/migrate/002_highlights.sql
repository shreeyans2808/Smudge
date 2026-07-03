CREATE TABLE IF NOT EXISTS highlights (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  page_key      TEXT NOT NULL,
  data          JSONB NOT NULL DEFAULT '[]',
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (page_key, user_id)
);
CREATE INDEX IF NOT EXISTS highlights_page_key_idx ON highlights(page_key);
