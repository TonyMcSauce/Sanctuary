-- Milestone 6: details about each file in the Library. The bytes themselves live in Workers KV (see worker/files.ts).
-- Additive only, so the previous release keeps working against this schema.
-- Files are plain details like notes and tasks. They are not part of the end to end encrypted vault.

CREATE TABLE IF NOT EXISTS files (
  id           TEXT PRIMARY KEY,
  owner_id     TEXT NOT NULL,
  seq          INTEGER NOT NULL,
  version      INTEGER NOT NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  deleted_at   TEXT,
  name         TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size         INTEGER NOT NULL,
  note_id      TEXT,
  tags         TEXT NOT NULL,
  starred      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS files_owner_seq ON files (owner_id, seq);
