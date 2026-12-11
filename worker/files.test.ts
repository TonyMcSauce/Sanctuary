import { beforeEach, describe, expect, it } from 'vitest'
import { createVerifier } from './auth'
import { handleApi } from './handler'
import { MAX_FILE_BYTES } from './files'
import { createKeys, createTestDb, fakeBucket, PROJECT } from './test-utils'

let db: D1Database
let keys: Awaited<ReturnType<typeof createKeys>>
let verify: ReturnType<typeof createVerifier>
let files: ReturnType<typeof fakeBucket>

beforeEach(async () => {
  db = createTestDb()
  keys = await createKeys()
  verify = createVerifier(PROJECT, async () => keys.publicKey)
  files = fakeBucket()
})

const call = (path: string, token: string | null, init: { method?: string; body?: BodyInit; headers?: Record<string, string> } = {}, bucket: KVNamespace | null = files.bucket) =>
  handleApi(new Request(`https://x.test${path}`, { method: init.method ?? 'GET', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...init.headers }, body: init.body }), db, verify, bucket ?? undefined)

const bytes = (n: number) => new Uint8Array(n).fill(7)
const put = (id: string, token: string | null, body: Uint8Array, type = 'image/png') => call(`/api/files/${id}`, token, { method: 'PUT', body, headers: { 'content-type': type, 'content-length': String(body.byteLength) } })

describe('files', () => {
  it('stores a file and gives the same bytes back', async () => {
    const a = await keys.sign({ sub: 'user-a' })
    const res = await put('photo-0001', a, bytes(1000))
    expect(res.status).toBe(201)
    expect(await res.json()).toMatchObject({ id: 'photo-0001', size: 1000, content_type: 'image/png' })
    const got = await call('/api/files/photo-0001', a)
    expect(got.status).toBe(200)
    expect(got.headers.get('content-type')).toBe('image/png')
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(bytes(1000))
  })

  it('needs a signed in account', async () => {
    expect((await put('photo-0001', null, bytes(10))).status).toBe(401)
    expect((await call('/api/files/photo-0001', 'garbage')).status).toBe(401)
  })

  it("never lets one account reach another account's file", async () => {
    const a = await keys.sign({ sub: 'user-a' })
    const b = await keys.sign({ sub: 'user-b' })
    await put('secret-0001', a, bytes(50))
    expect((await call('/api/files/secret-0001', b)).status).toBe(404)
    expect((await call('/api/files/secret-0001', b, { method: 'DELETE' })).status).toBe(204)
    expect((await call('/api/files/secret-0001', a)).status).toBe(200) // B's delete only touched B's own key
    await put('secret-0001', b, bytes(5)) // same id, different owner, separate object
    expect([...files.store.keys()].sort()).toEqual(['u/user-a/secret-0001', 'u/user-b/secret-0001'])
    expect((await (await call('/api/files/secret-0001', a)).arrayBuffer()).byteLength).toBe(50)
  })

  it('refuses ids that could climb out of the account folder', async () => {
    const a = await keys.sign({ sub: 'user-a' })
    for (const id of ['..', '%2e%2e', 'a%2Fb', 'short', 'x'.repeat(65), 'has space1']) {
      const res = await put(id, a, bytes(10))
      expect(res.status, id).toBe(404)
    }
    expect(files.store.size).toBe(0)
  })

  it('rejects files over the limit and empty files, naming the reason', async () => {
    const a = await keys.sign({ sub: 'user-a' })
    const big = await call('/api/files/photo-0001', a, { method: 'PUT', body: bytes(10), headers: { 'content-length': String(MAX_FILE_BYTES + 1), 'content-type': 'image/png' } })
    expect(big.status).toBe(413)
    expect(await big.json()).toEqual({ error: 'too_large' })
    const noHeader = await call('/api/files/photo-0003', a, { method: 'PUT', body: new Uint8Array(MAX_FILE_BYTES + 1), headers: { 'content-type': 'image/png' } })
    expect(noHeader.status).toBe(413) // no length header: the bytes themselves are counted
    expect(files.store.size).toBe(0)
    const empty = await put('photo-0002', a, bytes(0))
    expect(empty.status).toBe(400)
    expect(await empty.json()).toEqual({ error: 'empty_file' })
  })

  it('serves anything that could run script as a plain download', async () => {
    const a = await keys.sign({ sub: 'user-a' })
    for (const type of ['text/html', 'image/svg+xml', 'application/javascript']) {
      const res = await put('page-00001', a, bytes(20), type)
      expect((await res.json() as { content_type: string }).content_type).toBe('application/octet-stream')
      const got = await call('/api/files/page-00001', a)
      expect(got.headers.get('content-type')).toBe('application/octet-stream')
      expect(got.headers.get('content-disposition')).toBe('attachment')
      expect(got.headers.get('x-content-type-options')).toBe('nosniff')
      expect(got.headers.get('content-security-policy')).toContain('sandbox')
    }
  })

  it('supports ranges so audio and video can seek', async () => {
    const a = await keys.sign({ sub: 'user-a' })
    await put('voice-0001', a, Uint8Array.from({ length: 100 }, (_, i) => i), 'audio/mp4')
    const part = await call('/api/files/voice-0001', a, { headers: { range: 'bytes=10-19' } })
    expect(part.status).toBe(206)
    expect(part.headers.get('content-range')).toBe('bytes 10-19/100')
    expect([...new Uint8Array(await part.arrayBuffer())]).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19])
  })

  it('handles open ended and trailing ranges, and refuses ones it cannot serve', async () => {
    const a = await keys.sign({ sub: 'user-a' })
    await put('voice-0002', a, Uint8Array.from({ length: 100 }, (_, i) => i), 'audio/mp4')
    const tail = await call('/api/files/voice-0002', a, { headers: { range: 'bytes=95-' } })
    expect(tail.status).toBe(206)
    expect(tail.headers.get('content-range')).toBe('bytes 95-99/100')
    const last = await call('/api/files/voice-0002', a, { headers: { range: 'bytes=-3' } })
    expect(last.headers.get('content-range')).toBe('bytes 97-99/100')
    const past = await call('/api/files/voice-0002', a, { headers: { range: 'bytes=500-600' } })
    expect(past.status).toBe(416)
    expect(past.headers.get('content-range')).toBe('bytes */100')
    expect((await call('/api/files/voice-0002', a, { headers: { range: 'bytes=nonsense' } })).status).toBe(416)
  })

  it('deletes a file and then says it is gone', async () => {
    const a = await keys.sign({ sub: 'user-a' })
    await put('photo-0001', a, bytes(10))
    expect((await call('/api/files/photo-0001', a, { method: 'DELETE' })).status).toBe(204)
    expect((await call('/api/files/photo-0001', a)).status).toBe(404)
  })

  it('says plainly when file storage is not set up yet', async () => {
    const a = await keys.sign({ sub: 'user-a' })
    const res = await call('/api/files/photo-0001', a, {}, null)
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'files_not_ready' })
  })

  it('rejects other methods', async () => {
    const a = await keys.sign({ sub: 'user-a' })
    expect((await call('/api/files/photo-0001', a, { method: 'POST', body: '{}' })).status).toBe(405)
  })
})
