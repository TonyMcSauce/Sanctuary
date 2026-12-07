-- Sanctuary cloud storage (Cloudflare D1). Every row belongs to one Firebase user (owner_id).
-- seq is a per-user counter that increases on every write, so devices can ask
-- "what changed since seq N" without trusting device clocks.

CREATE TABLE IF NOT EXISTS sync_counters (
  owner_id TEXT PRIMARY KEY,
  seq      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS folders (
  id         TEXT PRIMARY KEY,
  owner_id   TEXT NOT NULL,
  seq        INTEGER NOT NULL,
  version    INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  name       TEXT NOT NULL,
  parent_id  TEXT
);
CREATE INDEX IF NOT EXISTS folders_owner_seq ON folders (owner_id, seq);

CREATE TABLE IF NOT EXISTS notes (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL,
  seq         INTEGER NOT NULL,
  version     INTEGER NOT NULL,
  content_rev INTEGER NOT NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT,
  purged_at   TEXT,
  title       TEXT NOT NULL,
  content     TEXT,
  plain_text  TEXT NOT NULL,
  folder_id   TEXT,
  tags        TEXT NOT NULL,
  favourite   INTEGER NOT NULL,
  pinned      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS notes_owner_seq ON notes (owner_id, seq);
