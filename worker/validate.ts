import { MAX_CONTENT_BYTES, META_KEYS, TASK_FIELD_KEYS, type FolderWire, type NoteMeta, type NoteWire, type SubtaskWire, type TaskFields, type TaskWire } from '../src/services/sync/protocol'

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

export { isInt, isObject }
