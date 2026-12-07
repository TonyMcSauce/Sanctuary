import { MAX_CONTENT_BYTES, META_KEYS, type FolderWire, type NoteMeta, type NoteWire } from '../src/services/sync/protocol'

const ID = /^[A-Za-z0-9_-]{1,64}$/
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max
const isNullableStr = (v: unknown, max: number) => v === null || isStr(v, max)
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

export { isInt, isObject }
