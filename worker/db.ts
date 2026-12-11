import type { VaultKeyRecord } from '../src/services/crypto/types'
import type { BookmarkFields, BookmarkWire, FileFields, FileWire, FolderWire, NoteMeta, NoteWire, PushResult, TaskFields, TaskWire, VaultItemWire, VaultKeyRequest, VaultKeyResponse, WithSeq } from '../src/services/sync/protocol'

interface NoteRow {
  id: string; owner_id: string; seq: number; version: number; content_rev: number; created_at: string; updated_at: string
  deleted_at: string | null; purged_at: string | null; title: string; content: string | null; plain_text: string
  folder_id: string | null; tags: string; favourite: number; pinned: number; kind: string; entry_date: string | null; mood: string | null
}
interface TaskRow {
  id: string; owner_id: string; seq: number; version: number; created_at: string; updated_at: string; deleted_at: string | null
  title: string; details: string; due_date: string | null; due_time: string | null; priority: number; completed_at: string | null; subtasks: string; tags: string
}
interface BookmarkRow {
  id: string; owner_id: string; seq: number; version: number; created_at: string; updated_at: string; deleted_at: string | null
  url: string; title: string; note: string; tags: string; starred: number
}
interface FileRow {
  id: string; owner_id: string; seq: number; version: number; created_at: string; updated_at: string; deleted_at: string | null
  name: string; content_type: string; size: number; note_id: string | null; tags: string; starred: number
}
interface FolderRow {
  id: string; owner_id: string; seq: number; version: number; created_at: string; updated_at: string
  deleted_at: string | null; name: string; parent_id: string | null
}

interface VaultItemRow {
  id: string; owner_id: string; seq: number; version: number; key_id: string; kind: string; created_at: string; updated_at: string
  deleted_at: string | null; iv: string; ct: string
}
interface VaultKeyRow { owner_id: string; key_id: string; key_version: number; record: string; seq: number; updated_at: string }

const vaultItemFromRow = (r: VaultItemRow): WithSeq<VaultItemWire> => ({
  id: r.id, seq: r.seq, version: r.version, key_id: r.key_id, kind: 'note', created_at: r.created_at, updated_at: r.updated_at, deleted_at: r.deleted_at, iv: r.iv, ct: r.ct,
})

const noteFromRow = (r: NoteRow): WithSeq<NoteWire> => ({
  id: r.id, seq: r.seq, version: r.version, content_rev: r.content_rev, created_at: r.created_at, updated_at: r.updated_at,
  deleted_at: r.deleted_at, purged_at: r.purged_at, title: r.title, content: r.content ? JSON.parse(r.content) : null,
  plain_text: r.plain_text, folder_id: r.folder_id, tags: JSON.parse(r.tags), favourite: !!r.favourite, pinned: !!r.pinned,
  kind: r.kind === 'journal' ? 'journal' : 'note', entry_date: r.entry_date, mood: r.mood,
})
const taskFromRow = (r: TaskRow): WithSeq<TaskWire> => ({
  id: r.id, seq: r.seq, version: r.version, created_at: r.created_at, updated_at: r.updated_at, deleted_at: r.deleted_at,
  title: r.title, details: r.details, due_date: r.due_date, due_time: r.due_time, priority: r.priority, completed_at: r.completed_at,
  subtasks: JSON.parse(r.subtasks), tags: JSON.parse(r.tags),
})
const bookmarkFromRow = (r: BookmarkRow): WithSeq<BookmarkWire> => ({
  id: r.id, seq: r.seq, version: r.version, created_at: r.created_at, updated_at: r.updated_at, deleted_at: r.deleted_at,
  url: r.url, title: r.title, note: r.note, tags: JSON.parse(r.tags), starred: !!r.starred,
})
const fileFromRow = (r: FileRow): WithSeq<FileWire> => ({
  id: r.id, seq: r.seq, version: r.version, created_at: r.created_at, updated_at: r.updated_at, deleted_at: r.deleted_at,
  name: r.name, content_type: r.content_type, size: r.size, note_id: r.note_id, tags: JSON.parse(r.tags), starred: !!r.starred,
})
const folderFromRow = (r: FolderRow): WithSeq<FolderWire> => ({
  id: r.id, seq: r.seq, version: r.version, created_at: r.created_at, updated_at: r.updated_at, deleted_at: r.deleted_at, name: r.name, parent_id: r.parent_id,
})

const bump = (db: D1Database, uid: string) =>
  db.prepare('INSERT INTO sync_counters (owner_id, seq) VALUES (?, 1) ON CONFLICT(owner_id) DO UPDATE SET seq = seq + 1').bind(uid)
const SEQ = '(SELECT seq FROM sync_counters WHERE owner_id = ?)'

export async function pushNote(db: D1Database, uid: string, incoming: NoteWire, baseRev: number, meta: Partial<NoteMeta>): Promise<PushResult<NoteWire>> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await db.prepare('SELECT * FROM notes WHERE id = ?').bind(incoming.id).first<NoteRow>()
    if (existing && existing.owner_id !== uid) return { id: incoming.id, status: 'rejected', reason: 'forbidden' }

    if (!existing) {
      const [, insert] = await db.batch([
        bump(db, uid),
        db.prepare(
          `INSERT INTO notes (id, owner_id, seq, version, content_rev, created_at, updated_at, deleted_at, purged_at, title, content, plain_text, folder_id, tags, favourite, pinned, kind, entry_date, mood)
           VALUES (?, ?, ${SEQ}, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`,
        ).bind(incoming.id, uid, uid, incoming.version, incoming.content_rev, incoming.created_at, incoming.updated_at, incoming.deleted_at, incoming.purged_at,
          incoming.title, incoming.content ? JSON.stringify(incoming.content) : null, incoming.plain_text, incoming.folder_id, JSON.stringify(incoming.tags),
          incoming.favourite ? 1 : 0, incoming.pinned ? 1 : 0, incoming.kind, incoming.entry_date, incoming.mood),
      ])
      if (insert.meta.changes > 0) {
        const row = await db.prepare('SELECT * FROM notes WHERE id = ? AND owner_id = ?').bind(incoming.id, uid).first<NoteRow>()
        return { id: incoming.id, status: 'ok', record: noteFromRow(row!) }
      }
      continue
    }

    // A note deleted for good stays deleted.
    if (existing.purged_at) return { id: incoming.id, status: incoming.purged_at ? 'ok' : 'conflict', record: noteFromRow(existing) }

    const purging = !!(incoming.purged_at || meta.purged_at)
    const contentChanged = incoming.content_rev > baseRev
    const contentConflict = contentChanged && existing.content_rev !== baseRev && !purging
    const takeContent = (contentChanged && !contentConflict) || purging

    const sets = ['seq = ' + SEQ, 'version = version + 1', 'updated_at = CASE WHEN ? > updated_at THEN ? ELSE updated_at END']
    const params: (string | number | null)[] = [uid, incoming.updated_at, incoming.updated_at]
    const metaColumns: [keyof NoteMeta, (v: never) => string | number | null][] = [
      ['deleted_at', (v) => v], ['purged_at', (v) => v], ['folder_id', (v) => v],
      ['tags', (v: string[]) => JSON.stringify(v) as never], ['favourite', (v: boolean) => (v ? 1 : 0) as never], ['pinned', (v: boolean) => (v ? 1 : 0) as never],
      ['entry_date', (v) => v], ['mood', (v) => v],
    ]
    for (const [key, encode] of metaColumns) {
      if (key in meta) {
        sets.push(`${key} = ?`)
        params.push(encode(meta[key] as never))
      }
    }
    if (takeContent) {
      sets.push('title = ?', 'content = ?', 'plain_text = ?', 'content_rev = ?')
      params.push(incoming.title, incoming.content ? JSON.stringify(incoming.content) : null, incoming.plain_text, incoming.content_rev)
    }
    const [, update] = await db.batch([
      bump(db, uid),
      db.prepare(`UPDATE notes SET ${sets.join(', ')} WHERE id = ? AND owner_id = ? AND content_rev = ?`).bind(...params, incoming.id, uid, existing.content_rev),
    ])
    if (update.meta.changes === 0) continue // someone else wrote in between: look again
    const row = await db.prepare('SELECT * FROM notes WHERE id = ? AND owner_id = ?').bind(incoming.id, uid).first<NoteRow>()
    return { id: incoming.id, status: contentConflict ? 'conflict' : 'ok', record: noteFromRow(row!) }
  }
  return { id: incoming.id, status: 'rejected', reason: 'busy' }
}

export async function pushFolder(db: D1Database, uid: string, incoming: FolderWire): Promise<PushResult<FolderWire>> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await db.prepare('SELECT * FROM folders WHERE id = ?').bind(incoming.id).first<FolderRow>()
    if (existing && existing.owner_id !== uid) return { id: incoming.id, status: 'rejected', reason: 'forbidden' }
    if (!existing) {
      const [, insert] = await db.batch([
        bump(db, uid),
        db.prepare(
          `INSERT INTO folders (id, owner_id, seq, version, created_at, updated_at, deleted_at, name, parent_id)
           VALUES (?, ?, ${SEQ}, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`,
        ).bind(incoming.id, uid, uid, incoming.version, incoming.created_at, incoming.updated_at, incoming.deleted_at, incoming.name, incoming.parent_id),
      ])
      if (insert.meta.changes > 0) {
        const row = await db.prepare('SELECT * FROM folders WHERE id = ? AND owner_id = ?').bind(incoming.id, uid).first<FolderRow>()
        return { id: incoming.id, status: 'ok', record: folderFromRow(row!) }
      }
      continue
    }
    // Folders are simple: the most recent upload wins.
    const [, update] = await db.batch([
      bump(db, uid),
      db.prepare(`UPDATE folders SET seq = ${SEQ}, version = version + 1, updated_at = ?, deleted_at = ?, name = ?, parent_id = ? WHERE id = ? AND owner_id = ? AND version = ?`)
        .bind(uid, incoming.updated_at, incoming.deleted_at, incoming.name, incoming.parent_id, incoming.id, uid, existing.version),
    ])
    if (update.meta.changes === 0) continue
    const row = await db.prepare('SELECT * FROM folders WHERE id = ? AND owner_id = ?').bind(incoming.id, uid).first<FolderRow>()
    return { id: incoming.id, status: 'ok', record: folderFromRow(row!) }
  }
  return { id: incoming.id, status: 'rejected', reason: 'busy' }
}

const TASK_COLUMNS: [keyof TaskFields, (v: never) => string | number | null][] = [
  ['title', (v) => v], ['details', (v) => v], ['due_date', (v) => v], ['due_time', (v) => v], ['priority', (v) => v],
  ['completed_at', (v) => v], ['subtasks', (v: unknown) => JSON.stringify(v) as never], ['tags', (v: unknown) => JSON.stringify(v) as never], ['deleted_at', (v) => v],
]

/** Tasks merge field by field: only the fields the device changed are applied, the rest keep the cloud's values. */
export async function pushTask(db: D1Database, uid: string, incoming: TaskWire, fields: Partial<TaskFields>): Promise<PushResult<TaskWire>> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(incoming.id).first<TaskRow>()
    if (existing && existing.owner_id !== uid) return { id: incoming.id, status: 'rejected', reason: 'forbidden' }
    if (!existing) {
      const [, insert] = await db.batch([
        bump(db, uid),
        db.prepare(
          `INSERT INTO tasks (id, owner_id, seq, version, created_at, updated_at, deleted_at, title, details, due_date, due_time, priority, completed_at, subtasks, tags)
           VALUES (?, ?, ${SEQ}, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`,
        ).bind(incoming.id, uid, uid, incoming.version, incoming.created_at, incoming.updated_at, incoming.deleted_at, incoming.title, incoming.details,
          incoming.due_date, incoming.due_time, incoming.priority, incoming.completed_at, JSON.stringify(incoming.subtasks), JSON.stringify(incoming.tags)),
      ])
      if (insert.meta.changes > 0) {
        const row = await db.prepare('SELECT * FROM tasks WHERE id = ? AND owner_id = ?').bind(incoming.id, uid).first<TaskRow>()
        return { id: incoming.id, status: 'ok', record: taskFromRow(row!) }
      }
      continue
    }
    const sets = ['seq = ' + SEQ, 'version = version + 1', 'updated_at = CASE WHEN ? > updated_at THEN ? ELSE updated_at END']
    const params: (string | number | null)[] = [uid, incoming.updated_at, incoming.updated_at]
    for (const [key, encode] of TASK_COLUMNS) {
      if (key in fields) {
        sets.push(`${key} = ?`)
        params.push(encode(fields[key] as never))
      }
    }
    const [, update] = await db.batch([
      bump(db, uid),
      db.prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ? AND owner_id = ? AND version = ?`).bind(...params, incoming.id, uid, existing.version),
    ])
    if (update.meta.changes === 0) continue
    const row = await db.prepare('SELECT * FROM tasks WHERE id = ? AND owner_id = ?').bind(incoming.id, uid).first<TaskRow>()
    return { id: incoming.id, status: 'ok', record: taskFromRow(row!) }
  }
  return { id: incoming.id, status: 'rejected', reason: 'busy' }
}

const BOOKMARK_COLUMNS: [keyof BookmarkFields, (v: never) => string | number | null][] = [
  ['url', (v) => v], ['title', (v) => v], ['note', (v) => v], ['tags', (v: unknown) => JSON.stringify(v) as never],
  ['starred', (v: boolean) => (v ? 1 : 0) as never], ['deleted_at', (v) => v],
]

/** Bookmarks merge field by field, exactly like tasks. The owner check is in every statement. */
export async function pushBookmark(db: D1Database, uid: string, incoming: BookmarkWire, fields: Partial<BookmarkFields>): Promise<PushResult<BookmarkWire>> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await db.prepare('SELECT * FROM bookmarks WHERE id = ?').bind(incoming.id).first<BookmarkRow>()
    if (existing && existing.owner_id !== uid) return { id: incoming.id, status: 'rejected', reason: 'forbidden' }
    if (!existing) {
      const [, insert] = await db.batch([
        bump(db, uid),
        db.prepare(
          `INSERT INTO bookmarks (id, owner_id, seq, version, created_at, updated_at, deleted_at, url, title, note, tags, starred)
           VALUES (?, ?, ${SEQ}, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`,
        ).bind(incoming.id, uid, uid, incoming.version, incoming.created_at, incoming.updated_at, incoming.deleted_at, incoming.url, incoming.title,
          incoming.note, JSON.stringify(incoming.tags), incoming.starred ? 1 : 0),
      ])
      if (insert.meta.changes > 0) {
        const row = await db.prepare('SELECT * FROM bookmarks WHERE id = ? AND owner_id = ?').bind(incoming.id, uid).first<BookmarkRow>()
        return { id: incoming.id, status: 'ok', record: bookmarkFromRow(row!) }
      }
      continue
    }
    const sets = ['seq = ' + SEQ, 'version = version + 1', 'updated_at = CASE WHEN ? > updated_at THEN ? ELSE updated_at END']
    const params: (string | number | null)[] = [uid, incoming.updated_at, incoming.updated_at]
    for (const [key, encode] of BOOKMARK_COLUMNS) {
      if (key in fields) {
        sets.push(`${key} = ?`)
        params.push(encode(fields[key] as never))
      }
    }
    const [, update] = await db.batch([
      bump(db, uid),
      db.prepare(`UPDATE bookmarks SET ${sets.join(', ')} WHERE id = ? AND owner_id = ? AND version = ?`).bind(...params, incoming.id, uid, existing.version),
    ])
    if (update.meta.changes === 0) continue
    const row = await db.prepare('SELECT * FROM bookmarks WHERE id = ? AND owner_id = ?').bind(incoming.id, uid).first<BookmarkRow>()
    return { id: incoming.id, status: 'ok', record: bookmarkFromRow(row!) }
  }
  return { id: incoming.id, status: 'rejected', reason: 'busy' }
}

/** Only these change after a file exists. Its size and type are fixed, so an update can never swap them. */
const FILE_COLUMNS: [keyof FileFields, (v: never) => string | number | null][] = [
  ['name', (v) => v], ['note_id', (v) => v], ['tags', (v: unknown) => JSON.stringify(v) as never],
  ['starred', (v: boolean) => (v ? 1 : 0) as never], ['deleted_at', (v) => v],
]

/** File details merge field by field, like bookmarks. The owner check is in every statement. */
export async function pushFile(db: D1Database, uid: string, incoming: FileWire, fields: Partial<FileFields>): Promise<PushResult<FileWire>> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await db.prepare('SELECT * FROM files WHERE id = ?').bind(incoming.id).first<FileRow>()
    if (existing && existing.owner_id !== uid) return { id: incoming.id, status: 'rejected', reason: 'forbidden' }
    if (!existing) {
      const [, insert] = await db.batch([
        bump(db, uid),
        db.prepare(
          `INSERT INTO files (id, owner_id, seq, version, created_at, updated_at, deleted_at, name, content_type, size, note_id, tags, starred)
           VALUES (?, ?, ${SEQ}, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`,
        ).bind(incoming.id, uid, uid, incoming.version, incoming.created_at, incoming.updated_at, incoming.deleted_at, incoming.name, incoming.content_type,
          incoming.size, incoming.note_id, JSON.stringify(incoming.tags), incoming.starred ? 1 : 0),
      ])
      if (insert.meta.changes > 0) {
        const row = await db.prepare('SELECT * FROM files WHERE id = ? AND owner_id = ?').bind(incoming.id, uid).first<FileRow>()
        return { id: incoming.id, status: 'ok', record: fileFromRow(row!) }
      }
      continue
    }
    const sets = ['seq = ' + SEQ, 'version = version + 1', 'updated_at = CASE WHEN ? > updated_at THEN ? ELSE updated_at END']
    const params: (string | number | null)[] = [uid, incoming.updated_at, incoming.updated_at]
    for (const [key, encode] of FILE_COLUMNS) {
      if (key in fields) {
        sets.push(`${key} = ?`)
        params.push(encode(fields[key] as never))
      }
    }
    const [, update] = await db.batch([
      bump(db, uid),
      db.prepare(`UPDATE files SET ${sets.join(', ')} WHERE id = ? AND owner_id = ? AND version = ?`).bind(...params, incoming.id, uid, existing.version),
    ])
    if (update.meta.changes === 0) continue
    const row = await db.prepare('SELECT * FROM files WHERE id = ? AND owner_id = ?').bind(incoming.id, uid).first<FileRow>()
    return { id: incoming.id, status: 'ok', record: fileFromRow(row!) }
  }
  return { id: incoming.id, status: 'rejected', reason: 'busy' }
}

export async function pull(db: D1Database, uid: string, since: number, limit: number) {
  // D1 allows at most 5 terms in one compound SELECT, so the ids come from two queries that are merged here.
  type IdRow = { kind: 'note' | 'folder' | 'task' | 'file' | 'bookmark' | 'vault_item' | 'vault_key'; id: string; seq: number }
  const [first, second] = await Promise.all([
    db
      .prepare(
        `SELECT 'note' AS kind, id, seq FROM notes WHERE owner_id = ?1 AND seq > ?2
       UNION ALL SELECT 'folder' AS kind, id, seq FROM folders WHERE owner_id = ?1 AND seq > ?2
       UNION ALL SELECT 'task' AS kind, id, seq FROM tasks WHERE owner_id = ?1 AND seq > ?2
       UNION ALL SELECT 'file' AS kind, id, seq FROM files WHERE owner_id = ?1 AND seq > ?2
       ORDER BY seq LIMIT ?3`,
      )
      .bind(uid, since, limit + 1)
      .all<IdRow>(),
    db
      .prepare(
        `SELECT 'bookmark' AS kind, id, seq FROM bookmarks WHERE owner_id = ?1 AND seq > ?2
       UNION ALL SELECT 'vault_item' AS kind, id, seq FROM vault_items WHERE owner_id = ?1 AND seq > ?2 AND key_id = (SELECT key_id FROM vault_keys WHERE owner_id = ?1)
       UNION ALL SELECT 'vault_key' AS kind, owner_id AS id, seq FROM vault_keys WHERE owner_id = ?1 AND seq > ?2
       ORDER BY seq LIMIT ?3`,
      )
      .bind(uid, since, limit + 1)
      .all<IdRow>(),
  ])
  const ids = { results: [...first.results, ...second.results].sort((a, b) => a.seq - b.seq).slice(0, limit + 1) }
  const rows = ids.results
  const more = rows.length > limit
  const page = more ? rows.slice(0, limit) : rows
  const noteIds = page.filter((r) => r.kind === 'note').map((r) => r.id)
  const folderIds = page.filter((r) => r.kind === 'folder').map((r) => r.id)
  const taskIds = page.filter((r) => r.kind === 'task').map((r) => r.id)
  const fileIds = page.filter((r) => r.kind === 'file').map((r) => r.id)
  const bookmarkIds = page.filter((r) => r.kind === 'bookmark').map((r) => r.id)
  const vaultItemIds = page.filter((r) => r.kind === 'vault_item').map((r) => r.id)
  const vaultKeySeq = page.find((r) => r.kind === 'vault_key')?.seq
  // D1 allows at most 100 bound values per query, so large pages are read in chunks.
  const load = async <T>(table: 'notes' | 'folders' | 'tasks' | 'bookmarks' | 'files' | 'vault_items', list: string[]) => {
    const out: T[] = []
    for (let i = 0; i < list.length; i += 80) {
      const part = list.slice(i, i + 80)
      const res = await db.prepare(`SELECT * FROM ${table} WHERE owner_id = ? AND id IN (${part.map(() => '?').join(',')})`).bind(uid, ...part).all<T>()
      out.push(...res.results)
    }
    return out
  }
  const [noteRows, folderRows, taskRows, bookmarkRows, fileRows, vaultItemRows, keyRow] = await Promise.all([
    load<NoteRow>('notes', noteIds), load<FolderRow>('folders', folderIds), load<TaskRow>('tasks', taskIds), load<BookmarkRow>('bookmarks', bookmarkIds), load<FileRow>('files', fileIds), load<VaultItemRow>('vault_items', vaultItemIds),
    vaultKeySeq === undefined ? Promise.resolve(null) : db.prepare('SELECT * FROM vault_keys WHERE owner_id = ?').bind(uid).first<VaultKeyRow>(),
  ])
  return {
    notes: noteRows.map(noteFromRow).sort((a, b) => a.seq - b.seq),
    folders: folderRows.map(folderFromRow).sort((a, b) => a.seq - b.seq),
    tasks: taskRows.map(taskFromRow).sort((a, b) => a.seq - b.seq),
    bookmarks: bookmarkRows.map(bookmarkFromRow).sort((a, b) => a.seq - b.seq),
    files: fileRows.map(fileFromRow).sort((a, b) => a.seq - b.seq),
    vault_items: vaultItemRows.map(vaultItemFromRow).sort((a, b) => a.seq - b.seq),
    vault_key: keyRow ? { record: JSON.parse(keyRow.record) as VaultKeyRecord, seq: keyRow.seq } : null,
    cursor: page.length ? page[page.length - 1].seq : since,
    more,
  }
}

/**
 * Vault items are opaque. The server checks ownership, that the item belongs to the CURRENT vault key,
 * and a simple version check. It cannot merge anything, so a stale push is a conflict the device resolves.
 */
export async function pushVaultItem(db: D1Database, uid: string, incoming: VaultItemWire, baseVersion: number): Promise<PushResult<VaultItemWire>> {
  const key = await db.prepare('SELECT key_id FROM vault_keys WHERE owner_id = ?').bind(uid).first<{ key_id: string }>()
  if (!key) return { id: incoming.id, status: 'rejected', reason: 'no_vault' }
  if (key.key_id !== incoming.key_id) return { id: incoming.id, status: 'rejected', reason: 'key_mismatch' }
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await db.prepare('SELECT * FROM vault_items WHERE id = ?').bind(incoming.id).first<VaultItemRow>()
    if (existing && existing.owner_id !== uid) return { id: incoming.id, status: 'rejected', reason: 'forbidden' }
    if (!existing) {
      if (baseVersion !== 0) return { id: incoming.id, status: 'rejected', reason: 'key_mismatch' }
      const [, insert] = await db.batch([
        bump(db, uid),
        db.prepare(
          `INSERT INTO vault_items (id, owner_id, seq, version, key_id, kind, created_at, updated_at, deleted_at, iv, ct)
           VALUES (?, ?, ${SEQ}, 1, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`,
        ).bind(incoming.id, uid, uid, incoming.key_id, incoming.kind, incoming.created_at, incoming.updated_at, incoming.deleted_at, incoming.iv, incoming.ct),
      ])
      if (insert.meta.changes > 0) {
        const row = await db.prepare('SELECT * FROM vault_items WHERE id = ? AND owner_id = ?').bind(incoming.id, uid).first<VaultItemRow>()
        return { id: incoming.id, status: 'ok', record: vaultItemFromRow(row!) }
      }
      continue
    }
    if (existing.key_id !== incoming.key_id) return { id: incoming.id, status: 'rejected', reason: 'key_mismatch' }
    if (existing.version !== baseVersion) return { id: incoming.id, status: 'conflict', record: vaultItemFromRow(existing) }
    const [, update] = await db.batch([
      bump(db, uid),
      db.prepare(`UPDATE vault_items SET seq = ${SEQ}, version = version + 1, updated_at = ?, deleted_at = ?, iv = ?, ct = ? WHERE id = ? AND owner_id = ? AND version = ?`)
        .bind(uid, incoming.updated_at, incoming.deleted_at, incoming.iv, incoming.ct, incoming.id, uid, existing.version),
    ])
    if (update.meta.changes === 0) continue
    const row = await db.prepare('SELECT * FROM vault_items WHERE id = ? AND owner_id = ?').bind(incoming.id, uid).first<VaultItemRow>()
    return { id: incoming.id, status: 'ok', record: vaultItemFromRow(row!) }
  }
  return { id: incoming.id, status: 'rejected', reason: 'busy' }
}

const currentKey = async (db: D1Database, uid: string): Promise<VaultKeyResponse> => {
  const row = await db.prepare('SELECT * FROM vault_keys WHERE owner_id = ?').bind(uid).first<VaultKeyRow>()
  return { status: 'conflict', record: row ? (JSON.parse(row.record) as VaultKeyRecord) : null }
}

/** The one place the wrapped vault key changes. First writer wins, and every change is a compare and swap. */
export async function changeVaultKey(db: D1Database, uid: string, req: VaultKeyRequest): Promise<VaultKeyResponse> {
  const row = await db.prepare('SELECT * FROM vault_keys WHERE owner_id = ?').bind(uid).first<VaultKeyRow>()
  const record = JSON.stringify(req.record)
  if (req.op === 'create') {
    if (row || req.record.key_version !== 1) return currentKey(db, uid)
    const [, insert] = await db.batch([
      bump(db, uid),
      db.prepare(`INSERT INTO vault_keys (owner_id, key_id, key_version, record, seq, updated_at) VALUES (?, ?, 1, ?, ${SEQ}, ?) ON CONFLICT(owner_id) DO NOTHING`)
        .bind(uid, req.record.key_id, record, uid, req.record.updated_at),
    ])
    return insert.meta.changes > 0 ? { status: 'ok', record: req.record } : currentKey(db, uid)
  }
  if (!row) return currentKey(db, uid)
  if (req.op === 'update') {
    if (req.record.key_id !== row.key_id || req.record.key_version !== req.base_version + 1 || row.key_version !== req.base_version) return currentKey(db, uid)
    const [, update] = await db.batch([
      bump(db, uid),
      db.prepare(`UPDATE vault_keys SET key_version = ?, record = ?, seq = ${SEQ}, updated_at = ? WHERE owner_id = ? AND key_id = ? AND key_version = ?`)
        .bind(req.record.key_version, record, uid, req.record.updated_at, uid, row.key_id, req.base_version),
    ])
    return update.meta.changes > 0 ? { status: 'ok', record: req.record } : currentKey(db, uid)
  }
  // reset
  if (row.key_id !== req.replaces_key_id || req.record.key_id === row.key_id || req.record.key_version !== 1) return currentKey(db, uid)
  const [, update] = await db.batch([
    bump(db, uid),
    db.prepare(`UPDATE vault_keys SET key_id = ?, key_version = 1, record = ?, seq = ${SEQ}, updated_at = ? WHERE owner_id = ? AND key_id = ?`)
      .bind(req.record.key_id, record, uid, req.record.updated_at, uid, req.replaces_key_id),
  ])
  if (update.meta.changes === 0) return currentKey(db, uid)
  // Items for the old key can no longer be pushed or pulled. Remove them for good.
  await db.prepare('DELETE FROM vault_items WHERE owner_id = ? AND key_id != ?').bind(uid, req.record.key_id).run()
  return { status: 'ok', record: req.record }
}
