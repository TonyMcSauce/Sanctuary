import { MAX_PUSH_ITEMS, MAX_VAULT_PUSH_ITEMS, type PushResponse } from '../src/services/sync/protocol'
import type { VerifyToken } from './auth'
import { fileIdFromRoute, handleFile } from './files'
import { changeVaultKey, pull, pushBookmark, pushFile, pushFolder, pushNote, pushTask, pushVaultItem } from './db'
import { isInt, isObject, parseBookmark, parseBookmarkFields, parseFile, parseFileFields, parseFolder, parseMeta, parseNote, parseTask, parseTaskFields, parseVaultItem, parseVaultKeyRequest } from './validate'

export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  FIREBASE_PROJECT_ID: string
  /** Optional so local development and tests need no limiter. */
  API_LIMITER?: RateLimit
  /** File storage. Optional until the KV namespace exists: file routes then answer 503 "files_not_ready". */
  FILES?: KVNamespace
}

const MAX_BODY = 6_000_000

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  })
const fail = (status: number, error: string) => json({ error }, status)

/** All API routing. `verify` is injected so tests can use their own signing keys. */
export async function handleApi(request: Request, db: D1Database, verify: VerifyToken, files?: KVNamespace): Promise<Response> {
  const url = new URL(request.url)
  const route = url.pathname.replace(/\/+$/, '')

  if (route === '/api/health') return request.method === 'GET' ? json({ ok: true }) : fail(405, 'method_not_allowed')
  const fileId = fileIdFromRoute(route)
  if (!fileId && route !== '/api/sync/push' && route !== '/api/sync/pull' && route !== '/api/vault/key') return fail(404, 'not_found')

  const header = request.headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token) return fail(401, 'missing_token')
  let uid: string
  try {
    uid = await verify(token)
  } catch {
    return fail(401, 'invalid_token')
  }

  if (fileId) return handleFile(request, uid, fileId, files)

  if (route === '/api/sync/pull') {
    if (request.method !== 'GET') return fail(405, 'method_not_allowed')
    const since = Number(url.searchParams.get('since') ?? '0')
    const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? '100'), 1), 200)
    if (!isInt(since) || !Number.isInteger(limit)) return fail(400, 'bad_request')
    return json(await pull(db, uid, since, limit))
  }

  if (request.method !== 'POST') return fail(405, 'method_not_allowed')
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (declared > MAX_BODY) return fail(413, 'too_large')
  const text = await request.text()
  if (text.length > MAX_BODY) return fail(413, 'too_large')
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return fail(400, 'bad_json')
  }
  if (route === '/api/vault/key') {
    const req = parseVaultKeyRequest(body)
    return req ? json(await changeVaultKey(db, uid, req)) : fail(400, 'bad_request')
  }
  if (!isObject(body) || !Array.isArray(body.notes) || !Array.isArray(body.folders)) return fail(400, 'bad_request')
  const taskItems = Array.isArray(body.tasks) ? body.tasks : []
  if (body.tasks !== undefined && !Array.isArray(body.tasks)) return fail(400, 'bad_request')
  const bookmarkItems = Array.isArray(body.bookmarks) ? body.bookmarks : []
  if (body.bookmarks !== undefined && !Array.isArray(body.bookmarks)) return fail(400, 'bad_request')
  const fileItems = Array.isArray(body.files) ? body.files : []
  if (body.files !== undefined && !Array.isArray(body.files)) return fail(400, 'bad_request')
  if (fileItems.length > MAX_PUSH_ITEMS) return fail(413, 'too_many_items')
  if (body.notes.length > MAX_PUSH_ITEMS || body.folders.length > MAX_PUSH_ITEMS || taskItems.length > MAX_PUSH_ITEMS || bookmarkItems.length > MAX_PUSH_ITEMS) return fail(413, 'too_many_items')

  const vaultItems = Array.isArray(body.vault_items) ? body.vault_items : []
  if (body.vault_items !== undefined && !Array.isArray(body.vault_items)) return fail(400, 'bad_request')
  if (vaultItems.length > MAX_VAULT_PUSH_ITEMS) return fail(413, 'too_many_items')

  const result: PushResponse = { notes: [], folders: [], tasks: [], bookmarks: [], files: [], vault_items: [] }
  // Folders first, so a note's folder exists by the time the note arrives.
  for (const item of body.folders) {
    const record = parseFolder(isObject(item) ? item.record : null)
    if (!record) {
      result.folders.push({ id: isObject(item) && isObject(item.record) ? String(item.record.id ?? '') : '', status: 'rejected', reason: 'invalid' })
      continue
    }
    result.folders.push(await pushFolder(db, uid, record))
  }
  for (const item of taskItems) {
    const record = parseTask(isObject(item) ? item.record : null)
    const fields = isObject(item) ? parseTaskFields(item.fields) : null
    if (!record || !fields) {
      result.tasks.push({ id: isObject(item) && isObject(item.record) ? String(item.record.id ?? '') : '', status: 'rejected', reason: 'invalid' })
      continue
    }
    result.tasks.push(await pushTask(db, uid, record, fields))
  }
  for (const item of bookmarkItems) {
    const record = parseBookmark(isObject(item) ? item.record : null)
    const fields = isObject(item) ? parseBookmarkFields(item.fields) : null
    if (!record || !fields) {
      result.bookmarks.push({ id: isObject(item) && isObject(item.record) ? String(item.record.id ?? '') : '', status: 'rejected', reason: 'invalid' })
      continue
    }
    result.bookmarks.push(await pushBookmark(db, uid, record, fields))
  }
  for (const item of fileItems) {
    const record = parseFile(isObject(item) ? item.record : null)
    const fields = isObject(item) ? parseFileFields(item.fields) : null
    if (!record || !fields) {
      result.files!.push({ id: isObject(item) && isObject(item.record) ? String(item.record.id ?? '') : '', status: 'rejected', reason: 'invalid' })
      continue
    }
    result.files!.push(await pushFile(db, uid, record, fields))
  }
  for (const item of vaultItems) {
    const record = parseVaultItem(isObject(item) ? item.record : null)
    const base = isObject(item) ? item.base_version : null
    if (!record || !isInt(base)) {
      result.vault_items.push({ id: isObject(item) && isObject(item.record) ? String(item.record.id ?? '') : '', status: 'rejected', reason: 'invalid' })
      continue
    }
    result.vault_items.push(await pushVaultItem(db, uid, record, base))
  }
  for (const item of body.notes) {
    const record = parseNote(isObject(item) ? item.record : null)
    const baseRev = isObject(item) ? item.base_rev : null
    const meta = isObject(item) ? parseMeta(item.meta) : null
    if (!record || !meta || !isInt(baseRev)) {
      result.notes.push({ id: isObject(item) && isObject(item.record) ? String(item.record.id ?? '') : '', status: 'rejected', reason: 'invalid' })
      continue
    }
    result.notes.push(await pushNote(db, uid, record, baseRev, meta))
  }
  return json(result)
}
