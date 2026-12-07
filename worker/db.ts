import type { FolderWire, NoteMeta, NoteWire, PushResult, TaskFields, TaskWire, WithSeq } from '../src/services/sync/protocol'

interface NoteRow {
  id: string; owner_id: string; seq: number; version: number; content_rev: number; created_at: string; updated_at: string
  deleted_at: string | null; purged_at: string | null; title: string; content: string | null; plain_text: string
  folder_id: string | null; tags: string; favourite: number; pinned: number; kind: string; entry_date: string | null; mood: string | null
}
interface TaskRow {
  id: string; owner_id: string; seq: number; version: number; created_at: string; updated_at: string; deleted_at: string | null
  title: string; details: string; due_date: string | null; due_time: string | null; priority: number; completed_at: string | null; subtasks: string; tags: string
}
interface FolderRow {
  id: string; owner_id: string; seq: number; version: number; created_at: string; updated_at: string
  deleted_at: string | null; name: string; parent_id: string | null
}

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

export async function pull(db: D1Database, uid: string, since: number, limit: number) {
  const ids = await db
    .prepare(
      `SELECT 'note' AS kind, id, seq FROM notes WHERE owner_id = ?1 AND seq > ?2
       UNION ALL SELECT 'folder' AS kind, id, seq FROM folders WHERE owner_id = ?1 AND seq > ?2
       UNION ALL SELECT 'task' AS kind, id, seq FROM tasks WHERE owner_id = ?1 AND seq > ?2
       ORDER BY seq LIMIT ?3`,
    )
    .bind(uid, since, limit + 1)
    .all<{ kind: 'note' | 'folder' | 'task'; id: string; seq: number }>()
  const rows = ids.results
  const more = rows.length > limit
  const page = more ? rows.slice(0, limit) : rows
  const noteIds = page.filter((r) => r.kind === 'note').map((r) => r.id)
  const folderIds = page.filter((r) => r.kind === 'folder').map((r) => r.id)
  const taskIds = page.filter((r) => r.kind === 'task').map((r) => r.id)
  const load = async <T>(table: 'notes' | 'folders' | 'tasks', list: string[]) => {
    if (list.length === 0) return [] as T[]
    const res = await db.prepare(`SELECT * FROM ${table} WHERE owner_id = ? AND id IN (${list.map(() => '?').join(',')})`).bind(uid, ...list).all<T>()
    return res.results
  }
  const [noteRows, folderRows, taskRows] = await Promise.all([load<NoteRow>('notes', noteIds), load<FolderRow>('folders', folderIds), load<TaskRow>('tasks', taskIds)])
  return {
    notes: noteRows.map(noteFromRow).sort((a, b) => a.seq - b.seq),
    folders: folderRows.map(folderFromRow).sort((a, b) => a.seq - b.seq),
    tasks: taskRows.map(taskFromRow).sort((a, b) => a.seq - b.seq),
    cursor: page.length ? page[page.length - 1].seq : since,
    more,
  }
}
