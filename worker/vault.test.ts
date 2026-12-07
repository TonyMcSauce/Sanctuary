import { beforeEach, describe, expect, it } from 'vitest'
import { createVerifier } from './auth'
import { handleApi } from './handler'
import { createKeys, createTestDb, PROJECT } from './test-utils'
import type { PullResponse, PushResponse, VaultItemWire, VaultKeyResponse } from '../src/services/sync/protocol'
import type { VaultKeyRecord } from '../src/services/crypto/types'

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

const keyRecord = (over: Partial<VaultKeyRecord> = {}): VaultKeyRecord => ({
  v: 1, key_id: 'key-1', key_version: 1, updated_at: '2026-01-01T00:00:00.000Z',
  pass: { iv: 'AAAAAAAAAAAAAAAA', ct: 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo=', kdf: { alg: 'PBKDF2-SHA256', iterations: 600000, salt: 'AAAAAAAAAAAAAAAAAAAAAA==' } },
  recovery: { iv: 'AAAAAAAAAAAAAAAA', ct: 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo=', kdf: { alg: 'HKDF-SHA256', iterations: 0, salt: 'AAAAAAAAAAAAAAAAAAAAAA==' } },
  ...over,
})
const item = (over: Partial<VaultItemWire> & { id: string }): VaultItemWire => ({
  key_id: 'key-1', kind: 'note', version: 0, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', deleted_at: null,
  iv: 'AAAAAAAAAAAAAAAA', ct: 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo=', ...over,
})
const keyOp = async (token: string, body: unknown) => (await (await call('/api/vault/key', token, body)).json()) as VaultKeyResponse
const pushItems = async (token: string, items: { record: VaultItemWire; base_version: number }[]) =>
  (await (await call('/api/sync/push', token, { notes: [], folders: [], vault_items: items })).json()) as PushResponse
const pull = async (token: string, since = 0) => (await (await call(`/api/sync/pull?since=${since}`, token)).json()) as PullResponse

describe('vault key', () => {
  it('the first device to create the vault wins, and a second device is told what exists', async () => {
    const t = await keys.sign()
    expect((await keyOp(t, { op: 'create', record: keyRecord() })).status).toBe('ok')
    const second = await keyOp(t, { op: 'create', record: keyRecord({ key_id: 'key-2' }) })
    expect(second.status).toBe('conflict')
    expect(second.record?.key_id).toBe('key-1')
  })

  it('refuses weak or malformed wrapped keys', async () => {
    const t = await keys.sign()
    const weak = keyRecord()
    weak.pass.kdf.iterations = 1000
    expect((await call('/api/vault/key', t, { op: 'create', record: weak })).status).toBe(400)
    expect((await call('/api/vault/key', t, { op: 'create', record: { ...keyRecord(), pass: 'nope' } })).status).toBe(400)
    expect((await call('/api/vault/key', t, { op: 'wipe', record: keyRecord() })).status).toBe(400)
  })

  it('changes the wrapped key with compare and swap, so a stale device cannot overwrite a newer one', async () => {
    const t = await keys.sign()
    await keyOp(t, { op: 'create', record: keyRecord() })
    expect((await keyOp(t, { op: 'update', base_version: 1, record: keyRecord({ key_version: 2 }) })).status).toBe('ok')
    const stale = await keyOp(t, { op: 'update', base_version: 1, record: keyRecord({ key_version: 2, updated_at: '2026-02-02T00:00:00.000Z' }) })
    expect(stale.status).toBe('conflict')
    expect(stale.record?.key_version).toBe(2)
    // It cannot swap in a different key generation either.
    expect((await keyOp(t, { op: 'update', base_version: 2, record: keyRecord({ key_id: 'key-9', key_version: 3 }) })).status).toBe('conflict')
  })

  it('keeps each person vault separate', async () => {
    const a = await keys.sign({ sub: 'user-a' })
    const b = await keys.sign({ sub: 'user-b' })
    await keyOp(a, { op: 'create', record: keyRecord() })
    expect((await keyOp(b, { op: 'create', record: keyRecord({ key_id: 'key-b' }) })).status).toBe('ok')
    expect((await pull(b)).vault_key?.record.key_id).toBe('key-b')
  })

  it('delivers the key to other devices through pull', async () => {
    const t = await keys.sign()
    await keyOp(t, { op: 'create', record: keyRecord() })
    const first = await pull(t)
    expect(first.vault_key?.record.key_id).toBe('key-1')
    await keyOp(t, { op: 'update', base_version: 1, record: keyRecord({ key_version: 2 }) })
    const next = await pull(t, first.cursor)
    expect(next.vault_key?.record.key_version).toBe(2)
    expect((await pull(t, next.cursor)).vault_key).toBeNull()
  })
})

describe('vault items', () => {
  it('needs a vault before items are accepted', async () => {
    const t = await keys.sign()
    const res = await pushItems(t, [{ record: item({ id: 'i1' }), base_version: 0 }])
    expect(res.vault_items[0]).toMatchObject({ status: 'rejected', reason: 'no_vault' })
  })

  it('stores ciphertext, versions it, and detects a stale device', async () => {
    const t = await keys.sign()
    await keyOp(t, { op: 'create', record: keyRecord() })
    const created = await pushItems(t, [{ record: item({ id: 'i1' }), base_version: 0 }])
    expect(created.vault_items[0].status).toBe('ok')
    expect(created.vault_items[0].record?.version).toBe(1)
    const edited = await pushItems(t, [{ record: item({ id: 'i1', ct: 'RURJVEVERURJVEVERURJVEVE' }), base_version: 1 }])
    expect(edited.vault_items[0].record?.version).toBe(2)
    const stale = await pushItems(t, [{ record: item({ id: 'i1', ct: 'U1RBTEVTVEFMRVNUQUxFWA==' }), base_version: 1 }])
    expect(stale.vault_items[0].status).toBe('conflict')
    expect(stale.vault_items[0].record?.ct).toBe('RURJVEVERURJVEVERURJVEVE')
  })

  it('refuses items for a key that is not the current one', async () => {
    const t = await keys.sign()
    await keyOp(t, { op: 'create', record: keyRecord() })
    const res = await pushItems(t, [{ record: item({ id: 'i1', key_id: 'old-key' }), base_version: 0 }])
    expect(res.vault_items[0]).toMatchObject({ status: 'rejected', reason: 'key_mismatch' })
  })

  it('does not let one account touch another account item', async () => {
    const a = await keys.sign({ sub: 'user-a' })
    const b = await keys.sign({ sub: 'user-b' })
    await keyOp(a, { op: 'create', record: keyRecord() })
    await keyOp(b, { op: 'create', record: keyRecord() })
    await pushItems(a, [{ record: item({ id: 'secret' }), base_version: 0 }])
    const res = await pushItems(b, [{ record: item({ id: 'secret' }), base_version: 0 }])
    expect(res.vault_items[0]).toMatchObject({ status: 'rejected', reason: 'forbidden' })
    expect((await pull(b)).vault_items).toHaveLength(0)
  })

  it('rejects malformed ciphertext and oversize batches', async () => {
    const t = await keys.sign()
    await keyOp(t, { op: 'create', record: keyRecord() })
    const bad = await pushItems(t, [{ record: item({ id: 'i1', ct: 'not base64!!' }), base_version: 0 }])
    expect(bad.vault_items[0]).toMatchObject({ status: 'rejected', reason: 'invalid' })
    const many = Array.from({ length: 21 }, (_, i) => ({ record: item({ id: `m${i}` }), base_version: 0 }))
    expect((await call('/api/sync/push', t, { notes: [], folders: [], vault_items: many })).status).toBe(413)
  })

  it('a reset removes every old item, and a device still pushing the old key is turned away', async () => {
    const t = await keys.sign()
    await keyOp(t, { op: 'create', record: keyRecord() })
    await pushItems(t, [{ record: item({ id: 'i1' }), base_version: 0 }])
    const before = await pull(t)
    expect(before.vault_items).toHaveLength(1)

    expect((await keyOp(t, { op: 'reset', replaces_key_id: 'someone-elses', record: keyRecord({ key_id: 'key-2' }) })).status).toBe('conflict')
    expect((await keyOp(t, { op: 'reset', replaces_key_id: 'key-1', record: keyRecord({ key_id: 'key-2' }) })).status).toBe('ok')

    const after = await pull(t, before.cursor)
    expect(after.vault_key?.record.key_id).toBe('key-2')
    expect((await pull(t)).vault_items).toHaveLength(0)
    const late = await pushItems(t, [{ record: item({ id: 'i2', key_id: 'key-1' }), base_version: 0 }])
    expect(late.vault_items[0]).toMatchObject({ status: 'rejected', reason: 'key_mismatch' })
    // A device that still thinks item i1 exists cannot resurrect it under the new key.
    const ghost = await pushItems(t, [{ record: item({ id: 'i1', key_id: 'key-2' }), base_version: 1 }])
    expect(ghost.vault_items[0].status).toBe('rejected')
  })

  it('never returns plaintext shaped fields: the server only holds iv and ct', async () => {
    const t = await keys.sign()
    await keyOp(t, { op: 'create', record: keyRecord() })
    await pushItems(t, [{ record: item({ id: 'i1' }), base_version: 0 }])
    const [row] = (await pull(t)).vault_items
    expect(Object.keys(row).sort()).toEqual(['created_at', 'ct', 'deleted_at', 'id', 'iv', 'key_id', 'kind', 'seq', 'updated_at', 'version'])
  })
})
