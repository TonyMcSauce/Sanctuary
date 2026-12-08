import { beforeEach, describe, expect, it } from 'vitest'
import { createVerifier } from './auth'
import { handleApi } from './handler'
import { bookmark, createKeys, createTestDb, PROJECT } from './test-utils'
import type { PullResponse, PushResponse } from '../src/services/sync/protocol'

let db: D1Database
let keys: Awaited<ReturnType<typeof createKeys>>
let verify: ReturnType<typeof createVerifier>
beforeEach(async () => {
  db = createTestDb()
  keys = await createKeys()
  verify = createVerifier(PROJECT, async () => keys.publicKey)
})

const call = (path: string, token: string, body?: unknown) =>
  handleApi(new Request(`https://x.test${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }), db, verify)
const push = async (token: string, bookmarks: unknown[]) => (await (await call('/api/sync/push', token, { notes: [], folders: [], bookmarks })).json()) as PushResponse
const pull = async (token: string, since = 0) => (await (await call(`/api/sync/pull?since=${since}&limit=200`, token)).json()) as PullResponse

describe('bookmark sync', () => {
  it('stores a new bookmark and returns it on pull', async () => {
    const token = await keys.sign({ sub: 'user-a' })
    const res = await push(token, [{ record: bookmark({ id: 'b1', title: 'Hello', tags: ['x'], starred: true }), fields: {} }])
    expect(res.bookmarks[0]).toMatchObject({ id: 'b1', status: 'ok' })
    const got = await pull(token)
    expect(got.bookmarks).toHaveLength(1)
    expect(got.bookmarks[0]).toMatchObject({ id: 'b1', title: 'Hello', url: 'https://example.com/read', tags: ['x'], starred: true, version: 1 })
  })

  it('merges field by field: a star and a rename from two devices both survive', async () => {
    const token = await keys.sign({ sub: 'user-a' })
    await push(token, [{ record: bookmark({ id: 'b1' }), fields: {} }])
    await push(token, [{ record: bookmark({ id: 'b1', updated_at: '2026-02-01T00:00:00.000Z' }), fields: { starred: true } }])
    await push(token, [{ record: bookmark({ id: 'b1', updated_at: '2026-02-02T00:00:00.000Z' }), fields: { title: 'Renamed' } }])
    const [b] = (await pull(token)).bookmarks
    expect(b).toMatchObject({ starred: true, title: 'Renamed', version: 3 })
  })

  it('carries a deletion to the other device', async () => {
    const token = await keys.sign({ sub: 'user-a' })
    await push(token, [{ record: bookmark({ id: 'b1' }), fields: {} }])
    await push(token, [{ record: bookmark({ id: 'b1' }), fields: { deleted_at: '2026-03-01T00:00:00.000Z' } }])
    expect((await pull(token)).bookmarks[0]?.deleted_at).toBe('2026-03-01T00:00:00.000Z')
  })
})

describe('bookmark validation', () => {
  const bad = (name: string, record: unknown, fields: unknown = {}) =>
    it(`rejects ${name}`, async () => {
      const token = await keys.sign({ sub: 'user-a' })
      const res = await push(token, [{ record, fields }])
      expect(res.bookmarks[0]).toMatchObject({ status: 'rejected', reason: 'invalid' })
      expect(await db.prepare('SELECT COUNT(*) AS n FROM bookmarks').first<{ n: number }>()).toEqual({ n: 0 })
    })

  bad('a javascript: address', bookmark({ id: 'b1', url: 'javascript:alert(1)' }))
  bad('a data: address', bookmark({ id: 'b1', url: 'data:text/html,<script>alert(1)</script>' }))
  bad('an address with a password in it', bookmark({ id: 'b1', url: 'https://user:pass@example.com/' }))
  bad('an address that is too long', bookmark({ id: 'b1', url: `https://example.com/${'a'.repeat(2100)}` }))
  bad('a title that is too long', bookmark({ id: 'b1', title: 'x'.repeat(301) }))
  bad('a note that is too long', bookmark({ id: 'b1', note: 'x'.repeat(2001) }))
  bad('too many tags', bookmark({ id: 'b1', tags: Array.from({ length: 21 }, (_, i) => `t${i}`) }))
  bad('an unknown field', { ...bookmark({ id: 'b1' }), owner_id: 'user-b' })
  bad('a bad id', bookmark({ id: 'bad id!' }))
  bad('a field update that sneaks in a bad address', bookmark({ id: 'b1' }), { url: 'javascript:alert(1)' })

  it('rejects a bad address in a partial update and leaves the stored one alone', async () => {
    const token = await keys.sign({ sub: 'user-a' })
    await push(token, [{ record: bookmark({ id: 'b1' }), fields: {} }])
    const res = await push(token, [{ record: bookmark({ id: 'b1' }), fields: { url: 'javascript:alert(1)' } }])
    expect(res.bookmarks[0]).toMatchObject({ status: 'rejected' })
    expect((await pull(await keys.sign({ sub: 'user-a' }))).bookmarks[0]?.url).toBe('https://example.com/read')
  })

  it('answers 413 for more than the batch limit', async () => {
    const token = await keys.sign({ sub: 'user-a' })
    const items = Array.from({ length: 51 }, (_, i) => ({ record: bookmark({ id: `b${i}` }), fields: {} }))
    expect((await call('/api/sync/push', token, { notes: [], folders: [], bookmarks: items })).status).toBe(413)
  })
})

describe('large pulls', () => {
  it('returns a full page of 150 items within D1 limits', async () => {
    const token = await keys.sign({ sub: 'user-a' })
    for (let batch = 0; batch < 3; batch++) {
      const items = Array.from({ length: 50 }, (_, i) => ({ record: bookmark({ id: `b${batch}-${i}` }), fields: {} }))
      await push(token, items)
    }
    const got = (await (await call('/api/sync/pull?since=0&limit=200', token)).json()) as PullResponse
    expect(got.bookmarks).toHaveLength(150)
    expect(got.more).toBe(false)
  })
})

