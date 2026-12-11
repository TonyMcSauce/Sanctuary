/**
 * File storage (Milestone 6). Bytes live in Workers KV (free plan, no card needed), one value per file, under a key that starts with the
 * verified account id, so one account can never name another account's file. Metadata (name, kind,
 * links to notes) is a separate, later step and travels through normal sync.
 */

import { MAX_FILE_BYTES } from '../src/services/sync/protocol'

export { MAX_FILE_BYTES }

/** File ids are made by the app (random, url safe). Anything else is refused before it can reach a key. */
const FILE_ID = /^[A-Za-z0-9_-]{8,64}$/

/**
 * Types a browser may show inside the page. Everything else is stored and served as a plain download,
 * so an uploaded .html or .svg can never run script on Sanctuary's own address.
 */
const INLINE_TYPES = new Set([
  'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif',
  'application/pdf',
  'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/webm',
  'video/mp4', 'video/webm', 'video/quicktime',
])
const FALLBACK_TYPE = 'application/octet-stream'

/** Reads "bytes=a-b", "bytes=a-" or "bytes=-n" against a file of `size` bytes. null means the range cannot be served. */
export function parseRange(header: string, size: number): { start: number; end: number } | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m || (m[1] === '' && m[2] === '') || size === 0) return null
  let start: number
  let end: number
  if (m[1] === '') {
    const last = Number(m[2])
    if (last === 0) return null
    start = Math.max(0, size - last)
    end = size - 1
  } else {
    start = Number(m[1])
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1)
  }
  return start <= end && start < size ? { start, end } : null
}

const keyFor = (uid: string, id: string) => `u/${encodeURIComponent(uid)}/${id}`

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  })
const fail = (status: number, error: string) => json({ error }, status)

export const fileIdFromRoute = (route: string): string | null => {
  const m = /^\/api\/files\/([^/]+)$/.exec(route)
  return m && FILE_ID.test(m[1]) ? m[1] : null
}

/** Reads a request body, giving up (null) as soon as it grows past `limit` bytes. */
async function readCapped(request: Request, limit: number): Promise<ArrayBuffer | null> {
  if (!request.body) return new ArrayBuffer(0)
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > limit) {
      await reader.cancel().catch(() => undefined)
      return null
    }
    chunks.push(value)
  }
  const out = new Uint8Array(total)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.byteLength
  }
  return out.buffer
}

/** Serves PUT (upload), GET (download or preview) and DELETE for /api/files/:id. */
export async function handleFile(request: Request, uid: string, id: string, store: KVNamespace | undefined): Promise<Response> {
  if (!store) return fail(503, 'files_not_ready')
  const key = keyFor(uid, id)

  if (request.method === 'PUT') {
    // A header that already says too big is refused without reading anything.
    const declared = request.headers.get('content-length')
    if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > MAX_FILE_BYTES)) return fail(413, 'too_large')
    // The header can be missing or wrong, so the bytes are counted as they arrive and the read stops at the limit.
    const bytes = await readCapped(request, MAX_FILE_BYTES)
    if (!bytes) return fail(413, 'too_large')
    if (bytes.byteLength === 0) return fail(400, 'empty_file')
    const asked = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
    const contentType = INLINE_TYPES.has(asked) ? asked : FALLBACK_TYPE
    await store.put(key, bytes, { metadata: { contentType } })
    return json({ id, size: bytes.byteLength, content_type: contentType }, 201)
  }

  if (request.method === 'GET') {
    const hit = await store.getWithMetadata<{ contentType?: string }>(key, 'arrayBuffer')
    if (!hit.value) return fail(404, 'not_found')
    const bytes = hit.value
    const stored = hit.metadata?.contentType ?? FALLBACK_TYPE
    const type = INLINE_TYPES.has(stored) ? stored : FALLBACK_TYPE
    const headers = new Headers({
      'content-type': type,
      'content-disposition': INLINE_TYPES.has(type) ? 'inline' : 'attachment',
      'x-content-type-options': 'nosniff',
      // Even a type we trust gets no powers if it is ever opened as its own page.
      'content-security-policy': "sandbox; default-src 'none'",
      'cache-control': 'private, no-store',
      'accept-ranges': 'bytes',
    })
    const asked = request.headers.get('range')
    if (asked) {
      const range = parseRange(asked, bytes.byteLength)
      if (!range) {
        headers.set('content-range', `bytes */${bytes.byteLength}`)
        return new Response(null, { status: 416, headers })
      }
      const part = bytes.slice(range.start, range.end + 1)
      headers.set('content-range', `bytes ${range.start}-${range.end}/${bytes.byteLength}`)
      headers.set('content-length', String(part.byteLength))
      return new Response(part, { status: 206, headers })
    }
    headers.set('content-length', String(bytes.byteLength))
    return new Response(bytes, { status: 200, headers })
  }

  if (request.method === 'DELETE') {
    await store.delete(key)
    return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
  }

  return fail(405, 'method_not_allowed')
}
