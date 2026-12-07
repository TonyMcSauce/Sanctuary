-- Milestone 5: the private vault. The server only ever stores ciphertext and the wrapped
-- (passphrase and recovery protected) vault key. It never sees a passphrase or plaintext.
-- Additive only, so the previous release keeps working against this schema.

CREATE TABLE IF NOT EXISTS vault_keys (
  owner_id    TEXT PRIMARY KEY,
  key_id      TEXT NOT NULL,
  key_version INTEGER NOT NULL,
  record      TEXT NOT NULL,
  seq         INTEGER NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vault_items (
  id         TEXT PRIMARY KEY,
  owner_id   TEXT NOT NULL,
  seq        INTEGER NOT NULL,
  version    INTEGER NOT NULL,
  key_id     TEXT NOT NULL,
  kind       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  iv         TEXT NOT NULL,
  ct         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS vault_items_owner_seq ON vault_items (owner_id, seq);
