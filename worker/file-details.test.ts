import { beforeEach, describe, expect, it } from 'vitest'
import { createVerifier } from './auth'
import { handleApi } from './handler'
import { createKeys, createTestDb, file, PROJECT } from './test-utils'
import { MAX_FILE_BYTES, type PullResponse, type PushResponse } from '../src/services/sync/protocol'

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
const push = async (token: string, files: unknown[]) => (await (await call('/api/sync/push', token, { notes: [], folders: [], files })).json()) as PushResponse
const pull = async (token: string, since = 0) => (await (await call(`/api/sync/pull?since=${since}&limit=200`, token)).json()) as PullResponse

describe('file details sync', () => {
  it('stores a new file record and returns it on pull', async () => {
    const token = await keys.sign({ sub: 'user-a' })
    const res = await push(token, [{ record: file({ id: 'file-0001', name: 'Trip.PNG', tags: ['travel'], starred: true, note_id: 'note1' }), fields: {} }])
    expect(res.files?.[0]).toMatchObject({ id: 'file-0001', status: 'ok' })
    const got = await pull(token)
    expect(got.files).toHaveLength(1)
    expect(got.files?.[0]).toMatchObject({ id: 'file-0001', name: 'Trip.PNG', content_type: 'image/png', size: 2048, tags: ['travel'], starred: true, note_id: 'note1', version: 1 })
  })

  it('merges field by field: a star and a rename from two devices both survive', async () => {
    const token = await keys.sign({ sub: 'user-a' })
    await push(token, [{ record: file({ id: 'file-0001' }), fields: {} }])
    await push(token, [{ record: file({ id: 'file-0001', updated_at: '2026-02-01T00:00:00.000Z' }), fields: { starred: true } }])
    await push(token, [{ record: file({ id: 'file-0001', updated_at: '2026-02-02T00:00:00.000Z' }), fields: { name: 'Renamed.png' } }])
    expect((await pull(token)).files?.[0]).toMatchObject({ starred: true, name: 'Renamed.png', version: 3 })
  })

  it('never lets an update change the size or type of a file that exists', async () => {
    const token = await keys.sign({ sub: 'user-a' })
    await push(token, [{ record: file({ id: 'file-0001' }), fields: {} }])
    await push(token, [{ record: file({ id: 'file-0001' }), fields: { size: 5, content_type: 'text/html', name: 'ok.png' } }])
    expect((await pull(token)).files?.[0]).toMatchObject({ size: 2048, content_type: 'image/png', name: 'ok.png' })
  })

  it('carries a deletion to the other device', async () => {
    const token = await keys.sign({ sub: 'user-a' })
    await push(token, [{ record: file({ id: 'file-0001' }), fields: {} }])
    await push(token, [{ record: file({ id: 'file-0001' }), fields: { deleted_at: '2026-03-01T00:00:00.000Z' } }])
    expect((await pull(token)).files?.[0]?.deleted_at).toBe('2026-03-01T00:00:00.000Z')
  })
})

describe('file details validation', () => {
  const bad = (name: string, record: unknown, fields: unknown = {}) =>
    it(`rejects ${name}`, async () => {
      const token = await keys.sign({ sub: 'user-a' })
      const res = await push(token, [{ record, fields }])
      expect(res.files?.[0]).toMatchObject({ status: 'rejected', reason: 'invalid' })
      expect(await db.prepare('SELECT COUNT(*) AS n FROM files').first<{ n: number }>()).toEqual({ n: 0 })
    })

  bad('an empty name', file({ id: 'file-0001', name: '   ' }))
  bad('a name with a path in it', file({ id: 'file-0001', name: '../../etc/passwd' }))
  bad('a name with a backslash', file({ id: 'file-0001', name: 'a\\b.png' }))
  bad('a name with a control character', file({ id: 'file-0001', name: 'a\u0000b.png' }))
  bad('a name that is too long', file({ id: 'file-0001', name: 'x'.repeat(256) }))
  bad('a made up content type', file({ id: 'file-0001', content_type: 'not a type' }))
  bad('a size of zero', file({ id: 'file-0001', size: 0 }))
  bad('a size over the limit', file({ id: 'file-0001', size: MAX_FILE_BYTES + 1 }))
  bad('a size that is not a whole number', file({ id: 'file-0001', size: 12.5 }))
  bad('an id too short to name stored bytes', file({ id: 'f1' }))
  bad('an id with odd characters', file({ id: 'file/../0001' }))
  bad('too many tags', file({ id: 'file-0001', tags: Array.from({ length: 21 }, (_, i) => `t${i}`) }))
  bad('an unknown field', { ...file({ id: 'file-0001' }), owner_id: 'user-b' })
  bad('a bad note link', file({ id: 'file-0001', note_id: 'bad id!' }))

  it('answers 413 for more than the batch limit', async () => {
    const token = await keys.sign({ sub: 'user-a' })
    const items = Array.from({ length: 51 }, (_, i) => ({ record: file({ id: `file-${String(i).padStart(4, '0')}` }), fields: {} }))
    expect((await call('/api/sync/push', token, { notes: [], folders: [], files: items })).status).toBe(413)
  })

  it('returns a full page of mixed 150 items within D1 limits', async () => {
    const token = await keys.sign({ sub: 'user-a' })
    for (let batch = 0; batch < 3; batch++) await push(token, Array.from({ length: 50 }, (_, i) => ({ record: file({ id: `file-${batch}-${String(i).padStart(3, '0')}` }), fields: {} })))
    const got = await pull(token)
    expect(got.files).toHaveLength(150)
    expect(got.more).toBe(false)
  })
})
