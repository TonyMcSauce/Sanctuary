-- Milestone 4: journal entries are notes with kind = 'journal', and tasks get their own table.
-- Everything here is additive, so the previous release keeps working against this schema.

ALTER TABLE notes ADD COLUMN kind       TEXT NOT NULL DEFAULT 'note';
ALTER TABLE notes ADD COLUMN entry_date TEXT;
ALTER TABLE notes ADD COLUMN mood       TEXT;

CREATE TABLE IF NOT EXISTS tasks (
  id           TEXT PRIMARY KEY,
  owner_id     TEXT NOT NULL,
  seq          INTEGER NOT NULL,
  version      INTEGER NOT NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  deleted_at   TEXT,
  title        TEXT NOT NULL,
  details      TEXT NOT NULL,
  due_date     TEXT,
  due_time     TEXT,
  priority     INTEGER NOT NULL,
  completed_at TEXT,
  subtasks     TEXT NOT NULL,
  tags         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS tasks_owner_seq ON tasks (owner_id, seq);
