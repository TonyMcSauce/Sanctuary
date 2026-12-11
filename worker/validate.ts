import { FILE_FIELD_KEYS, MAX_FILE_BYTES, MAX_FILE_NAME, MAX_FILE_TAGS, type FileFields, type FileWire, BOOKMARK_FIELD_KEYS, MAX_BOOKMARK_NOTE, MAX_BOOKMARK_TAGS, MAX_BOOKMARK_TITLE, MAX_VAULT_CT, MAX_CONTENT_BYTES, META_KEYS, TASK_FIELD_KEYS, type BookmarkFields, type BookmarkWire, type FolderWire, type NoteMeta, type NoteWire, type SubtaskWire, type TaskFields, type TaskWire, type VaultItemWire, type VaultKeyRequest } from '../src/services/sync/protocol'
import { isSafeBookmarkUrl } from '../src/services/sync/bookmarkUrl'
import { MIN_KDF_ITERATIONS_WIRE } from '../src/services/crypto/limits'
import type { VaultKeyRecord } from '../src/services/crypto/types'

const ID = /^[A-Za-z0-9_-]{1,64}$/
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max
const isNullableStr = (v: unknown, max: number) => v === null || isStr(v, max)
const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^\d{2}:\d{2}$/
const isNullableDate = (v: unknown) => v === null || (typeof v === 'string' && DATE.test(v))
const isNullableTime = (v: unknown) => v === null || (typeof v === 'string' && TIME.test(v))
const isNullableId = (v: unknown) => v === null || (typeof v === 'string' && ID.test(v))
const isInt = (v: unknown, min = 0): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v < 1e12

export function parseNote(value: unknown): NoteWire | null {
  if (!isObject(value)) return null
  const v = value
  if (typeof v.id !== 'string' || !ID.test(v.id)) return null
  if (!isInt(v.version, 1) || !isInt(v.content_rev, 1)) return null
  if (!isStr(v.created_at, 40) || !isStr(v.updated_at, 40) || !isNullableStr(v.deleted_at, 40) || !isNullableStr(v.purged_at, 40)) return null
  if (!isStr(v.title, 1000) || !isStr(v.plain_text, 600_000)) return null
  if (!isNullableId(v.folder_id)) return null
  if (!Array.isArray(v.tags) || v.tags.length > 50 || !v.tags.every((t) => isStr(t, 64))) return null
  if (typeof v.favourite !== 'boolean' || typeof v.pinned !== 'boolean') return null
  const kind = v.kind === undefined ? 'note' : v.kind
  if (kind !== 'note' && kind !== 'journal') return null
  const entryDate = v.entry_date === undefined ? null : v.entry_date
  if (!isNullableDate(entryDate)) return null
  const mood = v.mood === undefined ? null : v.mood
  if (!isNullableStr(mood, 16)) return null
  let content: NoteWire['content'] = null
  if (v.content !== null) {
    if (!isObject(v.content) || typeof v.content.type !== 'string') return null
    if (JSON.stringify(v.content).length > MAX_CONTENT_BYTES) return null
    content = v.content as NoteWire['content']
  }
  return {
    id: v.id, version: v.version, content_rev: v.content_rev, created_at: v.created_at, updated_at: v.updated_at,
    deleted_at: v.deleted_at as string | null, purged_at: v.purged_at as string | null, title: v.title, content,
    plain_text: v.plain_text, folder_id: v.folder_id as string | null, tags: v.tags as string[], favourite: v.favourite, pinned: v.pinned,
    kind, entry_date: entryDate as string | null, mood: mood as string | null,
  }
}

export function parseMeta(value: unknown): Partial<NoteMeta> | null {
  if (!isObject(value)) return null
  const out: Partial<NoteMeta> = {}
  for (const key of Object.keys(value)) {
    if (!(META_KEYS as readonly string[]).includes(key)) return null
  }
  if ('deleted_at' in value) { if (!isNullableStr(value.deleted_at, 40)) return null; out.deleted_at = value.deleted_at as string | null }
  if ('purged_at' in value) { if (!isNullableStr(value.purged_at, 40)) return null; out.purged_at = value.purged_at as string | null }
  if ('folder_id' in value) { if (!isNullableId(value.folder_id)) return null; out.folder_id = value.folder_id as string | null }
  if ('tags' in value) { if (!Array.isArray(value.tags) || value.tags.length > 50 || !value.tags.every((t) => isStr(t, 64))) return null; out.tags = value.tags as string[] }
  if ('favourite' in value) { if (typeof value.favourite !== 'boolean') return null; out.favourite = value.favourite }
  if ('pinned' in value) { if (typeof value.pinned !== 'boolean') return null; out.pinned = value.pinned }
  if ('entry_date' in value) { if (!isNullableDate(value.entry_date)) return null; out.entry_date = value.entry_date as string | null }
  if ('mood' in value) { if (!isNullableStr(value.mood, 16)) return null; out.mood = value.mood as string | null }
  return out
}

export function parseFolder(value: unknown): FolderWire | null {
  if (!isObject(value)) return null
  const v = value
  if (typeof v.id !== 'string' || !ID.test(v.id)) return null
  if (!isInt(v.version, 1)) return null
  if (!isStr(v.created_at, 40) || !isStr(v.updated_at, 40) || !isNullableStr(v.deleted_at, 40)) return null
  if (!isStr(v.name, 200) || !isNullableId(v.parent_id)) return null
  return { id: v.id, version: v.version, created_at: v.created_at, updated_at: v.updated_at, deleted_at: v.deleted_at as string | null, name: v.name, parent_id: v.parent_id as string | null }
}

function parseSubtasks(value: unknown): SubtaskWire[] | null {
  if (!Array.isArray(value) || value.length > 100) return null
  const out: SubtaskWire[] = []
  for (const item of value) {
    if (!isObject(item) || typeof item.id !== 'string' || !ID.test(item.id) || !isStr(item.title, 300) || typeof item.done !== 'boolean') return null
    out.push({ id: item.id, title: item.title, done: item.done })
  }
  return out
}

/** Validates only the fields that are present. Used for both a full task and a partial update. */
export function parseTaskFields(value: unknown): Partial<TaskFields> | null {
  if (!isObject(value)) return null
  for (const key of Object.keys(value)) if (!(TASK_FIELD_KEYS as readonly string[]).includes(key)) return null
  const out: Partial<TaskFields> = {}
  if ('title' in value) { if (!isStr(value.title, 500)) return null; out.title = value.title }
  if ('details' in value) { if (!isStr(value.details, 20_000)) return null; out.details = value.details }
  if ('due_date' in value) { if (!isNullableDate(value.due_date)) return null; out.due_date = value.due_date as string | null }
  if ('due_time' in value) { if (!isNullableTime(value.due_time)) return null; out.due_time = value.due_time as string | null }
  if ('priority' in value) { if (!isInt(value.priority) || (value.priority as number) > 3) return null; out.priority = value.priority as number }
  if ('completed_at' in value) { if (!isNullableStr(value.completed_at, 40)) return null; out.completed_at = value.completed_at as string | null }
  if ('subtasks' in value) { const s = parseSubtasks(value.subtasks); if (!s) return null; out.subtasks = s }
  if ('tags' in value) { if (!Array.isArray(value.tags) || value.tags.length > 50 || !value.tags.every((t) => isStr(t, 64))) return null; out.tags = value.tags as string[] }
  if ('deleted_at' in value) { if (!isNullableStr(value.deleted_at, 40)) return null; out.deleted_at = value.deleted_at as string | null }
  return out
}

export function parseTask(value: unknown): TaskWire | null {
  if (!isObject(value)) return null
  const v = value
  if (typeof v.id !== 'string' || !ID.test(v.id)) return null
  if (!isInt(v.version, 1) || !isStr(v.created_at, 40) || !isStr(v.updated_at, 40)) return null
  const { id: _i, version: _v, created_at: _c, updated_at: _u, ...rest } = v
  const fields = parseTaskFields(rest)
  if (!fields) return null
  for (const key of TASK_FIELD_KEYS) if (!(key in fields)) return null
  return { id: v.id, version: v.version, created_at: v.created_at, updated_at: v.updated_at, ...(fields as TaskFields) }
}

/** Validates only the fields that are present. Used for both a full bookmark and a partial update. */
export function parseBookmarkFields(value: unknown): Partial<BookmarkFields> | null {
  if (!isObject(value)) return null
  for (const key of Object.keys(value)) if (!(BOOKMARK_FIELD_KEYS as readonly string[]).includes(key)) return null
  const out: Partial<BookmarkFields> = {}
  if ('url' in value) { if (!isSafeBookmarkUrl(value.url)) return null; out.url = value.url }
  if ('title' in value) { if (!isStr(value.title, MAX_BOOKMARK_TITLE)) return null; out.title = value.title }
  if ('note' in value) { if (!isStr(value.note, MAX_BOOKMARK_NOTE)) return null; out.note = value.note }
  if ('tags' in value) { if (!Array.isArray(value.tags) || value.tags.length > MAX_BOOKMARK_TAGS || !value.tags.every((t) => isStr(t, 64))) return null; out.tags = value.tags as string[] }
  if ('starred' in value) { if (typeof value.starred !== 'boolean') return null; out.starred = value.starred }
  if ('deleted_at' in value) { if (!isNullableStr(value.deleted_at, 40)) return null; out.deleted_at = value.deleted_at as string | null }
  return out
}

export function parseBookmark(value: unknown): BookmarkWire | null {
  if (!isObject(value)) return null
  const v = value
  if (typeof v.id !== 'string' || !ID.test(v.id)) return null
  if (!isInt(v.version, 1) || !isStr(v.created_at, 40) || !isStr(v.updated_at, 40)) return null
  const { id: _i, version: _v, created_at: _c, updated_at: _u, ...rest } = v
  const fields = parseBookmarkFields(rest)
  if (!fields) return null
  for (const key of BOOKMARK_FIELD_KEYS) if (!(key in fields)) return null
  return { id: v.id, version: v.version, created_at: v.created_at, updated_at: v.updated_at, ...(fields as BookmarkFields) }
}

const CONTENT_TYPE = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,60}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,60}$/i

/** Validates only the fields that are present. Used for both a full file record and a partial update. */
export function parseFileFields(value: unknown): Partial<FileFields> | null {
  if (!isObject(value)) return null
  for (const key of Object.keys(value)) if (!(FILE_FIELD_KEYS as readonly string[]).includes(key)) return null
  const out: Partial<FileFields> = {}
  // A name is shown to people and used when saving, so it must be non empty and carry no path separators or control characters.
  if ('name' in value) { if (!isStr(value.name, MAX_FILE_NAME) || !value.name.trim() || /[\\/\u0000-\u001f]/.test(value.name)) return null; out.name = value.name }
  if ('content_type' in value) { if (!isStr(value.content_type, 127) || !CONTENT_TYPE.test(value.content_type)) return null; out.content_type = value.content_type.toLowerCase() }
  if ('size' in value) { if (!isInt(value.size, 1) || value.size > MAX_FILE_BYTES) return null; out.size = value.size }
  if ('note_id' in value) { if (!isNullableId(value.note_id)) return null; out.note_id = value.note_id as string | null }
  if ('tags' in value) { if (!Array.isArray(value.tags) || value.tags.length > MAX_FILE_TAGS || !value.tags.every((t) => isStr(t, 64))) return null; out.tags = value.tags as string[] }
  if ('starred' in value) { if (typeof value.starred !== 'boolean') return null; out.starred = value.starred }
  if ('deleted_at' in value) { if (!isNullableStr(value.deleted_at, 40)) return null; out.deleted_at = value.deleted_at as string | null }
  return out
}

export function parseFile(value: unknown): FileWire | null {
  if (!isObject(value)) return null
  const v = value
  // At least 8 characters, because the same id names the file's bytes in storage (see worker/files.ts).
  if (typeof v.id !== 'string' || !ID.test(v.id) || v.id.length < 8) return null
  if (!isInt(v.version, 1) || !isStr(v.created_at, 40) || !isStr(v.updated_at, 40)) return null
  const { id: _i, version: _v, created_at: _c, updated_at: _u, ...rest } = v
  const fields = parseFileFields(rest)
  if (!fields) return null
  for (const key of FILE_FIELD_KEYS) if (!(key in fields)) return null
  return { id: v.id, version: v.version, created_at: v.created_at, updated_at: v.updated_at, ...(fields as FileFields) }
}

export { isInt, isObject }

const B64 = /^[A-Za-z0-9+/]+={0,2}$/

export function parseVaultItem(value: unknown): VaultItemWire | null {
  if (!isObject(value)) return null
  const v = value
  if (typeof v.id !== 'string' || !ID.test(v.id) || typeof v.key_id !== 'string' || !ID.test(v.key_id)) return null
  if (v.kind !== 'note') return null
  if (!isInt(v.version, 0)) return null
  if (!isStr(v.created_at, 40) || !isStr(v.updated_at, 40) || !isNullableStr(v.deleted_at, 40)) return null
  if (!isStr(v.iv, 24) || !B64.test(v.iv) || !isStr(v.ct, MAX_VAULT_CT) || !B64.test(v.ct) || v.ct.length < 24) return null
  return { id: v.id, key_id: v.key_id, kind: 'note', version: v.version, created_at: v.created_at, updated_at: v.updated_at, deleted_at: v.deleted_at as string | null, iv: v.iv, ct: v.ct }
}

const parseSealed = (v: unknown): { iv: string; ct: string } | null =>
  isObject(v) && isStr(v.iv, 24) && B64.test(v.iv) && isStr(v.ct, 200) && B64.test(v.ct) ? { iv: v.iv, ct: v.ct } : null

const parseKdf = (v: unknown, alg: 'PBKDF2-SHA256' | 'HKDF-SHA256') => {
  if (!isObject(v) || v.alg !== alg || !isStr(v.salt, 64) || !B64.test(v.salt) || !isInt(v.iterations, 0)) return null
  if (alg === 'PBKDF2-SHA256' && (v.iterations < MIN_KDF_ITERATIONS_WIRE || v.iterations > 10_000_000)) return null
  return { alg, iterations: v.iterations, salt: v.salt }
}

/** The wrapped key record. The server cannot read it, but it can refuse weak or malformed ones. */
export function parseVaultKeyRecord(value: unknown): VaultKeyRecord | null {
  if (!isObject(value) || value.v !== 1) return null
  if (typeof value.key_id !== 'string' || !ID.test(value.key_id) || !isInt(value.key_version, 1) || !isStr(value.updated_at, 40)) return null
  const pass = isObject(value.pass) ? { sealed: parseSealed(value.pass), kdf: parseKdf(value.pass.kdf, 'PBKDF2-SHA256') } : null
  const recovery = isObject(value.recovery) ? { sealed: parseSealed(value.recovery), kdf: parseKdf(value.recovery.kdf, 'HKDF-SHA256') } : null
  if (!pass?.sealed || !pass.kdf || !recovery?.sealed || !recovery.kdf) return null
  return { v: 1, key_id: value.key_id, key_version: value.key_version, updated_at: value.updated_at, pass: { ...pass.sealed, kdf: pass.kdf }, recovery: { ...recovery.sealed, kdf: recovery.kdf } }
}

export function parseVaultKeyRequest(value: unknown): VaultKeyRequest | null {
  if (!isObject(value)) return null
  const record = parseVaultKeyRecord(value.record)
  if (!record) return null
  if (value.op === 'create') return { op: 'create', record }
  if (value.op === 'update' && isInt(value.base_version, 1)) return { op: 'update', record, base_version: value.base_version }
  if (value.op === 'reset' && typeof value.replaces_key_id === 'string' && ID.test(value.replaces_key_id)) return { op: 'reset', record, replaces_key_id: value.replaces_key_id }
  return null
}
