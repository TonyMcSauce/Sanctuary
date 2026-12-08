-- Milestone 6: bookmarks for the Library. Additive only, so the previous release keeps working against this schema.
-- Bookmarks are stored as plain text like notes and tasks. They are not part of the end to end encrypted vault.

CREATE TABLE IF NOT EXISTS bookmarks (
  id         TEXT PRIMARY KEY,
  owner_id   TEXT NOT NULL,
  seq        INTEGER NOT NULL,
  version    INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  url        TEXT NOT NULL,
  title      TEXT NOT NULL,
  note       TEXT NOT NULL,
  tags       TEXT NOT NULL,
  starred    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS bookmarks_owner_seq ON bookmarks (owner_id, seq);
