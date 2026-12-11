import { DatabaseSync } from 'node:sqlite'
import { readdirSync, readFileSync } from 'node:fs'
import { generateKeyPair, SignJWT } from 'jose'
import type { BookmarkWire, FileWire, NoteWire, TaskWire } from '../src/services/sync/protocol'

type Param = string | number | null

/** A minimal D1 look-alike backed by node:sqlite, so the real SQL runs in tests. */
export function createTestDb(): D1Database {
  const sqlite = new DatabaseSync(':memory:')
  const dir = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) sqlite.exec(readFileSync(new URL(file, dir), 'utf8'))
  // D1 refuses a compound SELECT with more than 5 terms. SQLite itself allows far more, so enforce it here.
  const checkD1Limits = (sql: string, params: Param[] = []) => {
    if (params.length > 100) throw new Error('D1_ERROR: too many SQL variables: SQLITE_ERROR')
    if ((sql.match(/\bUNION\b/gi) ?? []).length + 1 > 5) throw new Error('D1_ERROR: too many terms in compound SELECT: SQLITE_ERROR')
  }
  const statement = (sql: string, params: Param[] = []) => ({
    bind: (...next: Param[]) => {
      checkD1Limits(sql, next)
      return statement(sql, next)
    },
    first: async () => (sqlite.prepare(sql).get(...params) as unknown) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...params) as unknown[] }),
    run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } }),
  })
  return {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: ReturnType<typeof statement>[]) => {
      sqlite.exec('BEGIN')
      try {
        const out = []
        for (const s of statements) out.push(await s.run())
        sqlite.exec('COMMIT')
        return out
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  } as unknown as D1Database
}

export const PROJECT = 'sanctuary-test'

export async function createKeys() {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const sign = (claims: { sub?: string; aud?: string; iss?: string; exp?: string | number; alg?: string } = {}) =>
    new SignJWT({})
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(claims.sub ?? 'user-a')
      .setAudience(claims.aud ?? PROJECT)
      .setIssuer(claims.iss ?? `https://securetoken.google.com/${PROJECT}`)
      .setIssuedAt()
      .setExpirationTime(claims.exp ?? '1h')
      .sign(privateKey)
  return { publicKey, sign }
}

export const note = (over: Partial<NoteWire> & { id: string }): NoteWire => ({
  version: 1, content_rev: 1, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null, purged_at: null, title: 'T', content: { type: 'doc', content: [] }, plain_text: 'body',
  folder_id: null, tags: [], favourite: false, pinned: false, kind: 'note', entry_date: null, mood: null, ...over,
})

export const task = (over: Partial<TaskWire> & { id: string }): TaskWire => ({
  version: 1, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', deleted_at: null, title: 'Task', details: '',
  due_date: null, due_time: null, priority: 0, completed_at: null, subtasks: [], tags: [], ...over,
})

export const bookmark = (over: Partial<BookmarkWire> & { id: string }): BookmarkWire => ({
  version: 1, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', deleted_at: null,
  url: 'https://example.com/read', title: 'Example', note: '', tags: [], starred: false, ...over,
})

export const file = (over: Partial<FileWire> & { id: string }): FileWire => ({
  version: 1, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', deleted_at: null,
  name: 'holiday.png', content_type: 'image/png', size: 2048, note_id: null, tags: [], starred: false, ...over,
})

/** An in-memory R2 look-alike. */
export function fakeBucket() {
  const store = new Map<string, { bytes: ArrayBuffer; contentType?: string }>()
  const bucket = {
    put: async (key: string, value: ArrayBuffer, opts?: { httpMetadata?: { contentType?: string } }) => void store.set(key, { bytes: value, contentType: opts?.httpMetadata?.contentType }),
    get: async (key: string, opts?: { range?: Headers }) => {
      const hit = store.get(key)
      if (!hit) return null
      const range = opts?.range?.get('range')
      const m = range ? /bytes=(\d+)-(\d*)/.exec(range) : null
      const offset = m ? Number(m[1]) : 0
      const end = m && m[2] ? Number(m[2]) : hit.bytes.byteLength - 1
      const slice = m ? hit.bytes.slice(offset, end + 1) : hit.bytes
      return { body: new Blob([slice]).stream(), size: hit.bytes.byteLength, httpMetadata: { contentType: hit.contentType }, range: m ? { offset, length: slice.byteLength } : undefined }
    },
    delete: async (key: string) => void store.delete(key),
  }
  return { bucket: bucket as unknown as R2Bucket, store }
}
