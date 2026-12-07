import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { handleApi } from '../../../worker/handler'
import { createVerifier } from '../../../worker/auth'
import { createKeys, createTestDb, PROJECT } from '../../../worker/test-utils'
import { closeAllDatabases, getAllRecords, openUserDatabase } from '@/services/local'
import { SyncEngine } from '@/services/sync/engine'
import { NotesStore } from '@/modules/notes/store'
import { VaultStore } from './store'

let cloud: D1Database
let keys: Awaited<ReturnType<typeof createKeys>>
let online = true
let clock = 1_000_000
const opened: (VaultStore | NotesStore)[] = []

async function device(name: string, uid = 'user-a') {
  const db = await openUserDatabase(uid, undefined, name)
  const notes = new NotesStore(uid, name)
  opened.push(notes)
  await notes.init()
  const verify = createVerifier(PROJECT, async () => keys.publicKey)
  let vault: VaultStore
  const engine = new SyncEngine({
    uid,
    getDb: () => db,
    getToken: async () => keys.sign({ sub: uid }),
    onChanged: async () => {
      await notes.refresh()
      await vault.refresh()
    },
    isOnline: () => online,
    fetchFn: (async (path: string, init: RequestInit) => handleApi(new Request(`https://x.test${path}`, init), cloud, verify)) as typeof fetch,
  })
  vault = new VaultStore(uid, engine, name, () => clock)
  opened.push(vault)
  await vault.init()
  return { vault, engine, db, sync: () => engine.syncNow() }
}

const PASS = 'a long and private passphrase'

async function setUp(d: Awaited<ReturnType<typeof device>>, pass = PASS) {
  const setup = await d.vault.prepareSetup(pass)
  await setup.commit()
  return setup.recoveryKey
}

beforeEach(async () => {
  cloud = createTestDb()
  keys = await createKeys()
  online = true
  clock = 1_000_000
})
afterEach(async () => {
  opened.splice(0).forEach((s) => s.dispose())
  await closeAllDatabases()
  globalThis.indexedDB = new IDBFactory()
})

async function write(d: Awaited<ReturnType<typeof device>>, title: string, text: string) {
  const note = await d.vault.create()
  d.vault.edit(note.id, { title, text })
  await d.vault.flush()
  return note.id
}

describe('vault on one device', () => {
  it('offers setup when the cloud has no vault, and works once created', async () => {
    const a = await device('a')
    expect(a.vault.getSnapshot().status).toBe('no-vault')
    await setUp(a)
    expect(a.vault.getSnapshot().status).toBe('unlocked')
    await write(a, 'Secret', 'The combination is 4 8 15')
    expect(a.vault.getSnapshot().notes[0]).toMatchObject({ title: 'Secret', text: 'The combination is 4 8 15' })
  })

  it('will not offer setup while offline, since that could create a second vault', async () => {
    online = false
    const a = await device('a')
    expect(a.vault.getSnapshot().status).toBe('needs-connection')
  })

  it('locking clears everything readable, and unlocking with the wrong passphrase fails', async () => {
    const a = await device('a')
    await setUp(a)
    await write(a, 'Secret', 'hidden words')
    await a.vault.lock()
    expect(a.vault.getSnapshot()).toMatchObject({ status: 'locked', notes: [] })
    await expect(a.vault.unlock({ passphrase: 'wrong passphrase!!' })).rejects.toMatchObject({ reason: 'wrong-secret' })
    expect(a.vault.getSnapshot().notes).toEqual([])
    await a.vault.unlock({ passphrase: PASS })
    expect(a.vault.getSnapshot().notes[0].text).toBe('hidden words')
  })

  it('saves a pending edit (encrypted) when it locks mid typing', async () => {
    const a = await device('a')
    await setUp(a)
    const note = await a.vault.create()
    a.vault.edit(note.id, { title: 'Draft', text: 'typed just before the lock' })
    await a.vault.lock() // before the save delay has passed
    await a.vault.unlock({ passphrase: PASS })
    expect(a.vault.getSnapshot().notes[0]).toMatchObject({ title: 'Draft', text: 'typed just before the lock' })
  })

  it('refuses to create or edit while locked, and never writes plaintext', async () => {
    const a = await device('a')
    await setUp(a)
    await a.vault.lock()
    await expect(a.vault.create()).rejects.toThrow('locked')
    a.vault.edit('anything', { title: 'x' })
    expect(a.vault.getSnapshot().notes).toEqual([])
  })

  it('locks after inactivity and after being away, measured by the clock', async () => {
    const a = await device('a')
    await setUp(a)
    a.vault.setAutoLock(5)
    clock += 4 * 60_000
    await a.vault.checkIdle()
    expect(a.vault.unlocked).toBe(true)
    clock += 2 * 60_000
    await a.vault.checkIdle()
    expect(a.vault.unlocked).toBe(false)

    await a.vault.unlock({ passphrase: PASS })
    a.vault.pageHidden()
    clock += 10 * 60_000
    await a.vault.pageVisible()
    expect(a.vault.unlocked).toBe(false)
    expect(a.vault.getSnapshot().message).toMatch(/away/)
  })

  it('removes an item and leaves only an encryption of nothing behind', async () => {
    const a = await device('a')
    await setUp(a)
    const id = await write(a, 'Gone', 'burn after reading')
    await a.sync()
    const before = (await cloud.prepare('SELECT ct FROM vault_items WHERE id = ?').bind(id).first<{ ct: string }>())!.ct
    await a.vault.remove(id)
    await a.sync()
    const row = await cloud.prepare('SELECT ct, deleted_at FROM vault_items WHERE id = ?').bind(id).first<{ ct: string; deleted_at: string }>()
    expect(row!.deleted_at).toBeTruthy()
    expect(row!.ct).not.toBe(before)
    expect(a.vault.getSnapshot().notes).toHaveLength(0)
  })
})

describe('vault across devices', () => {
  it('a second device finds the vault, and unlocks it with the passphrase or the recovery key', async () => {
    const a = await device('a')
    const recovery = await setUp(a)
    await write(a, 'From laptop', 'hello phone')
    await a.sync()

    const b = await device('b')
    expect(b.vault.getSnapshot().status).toBe('locked')
    await b.sync()
    await b.vault.unlock({ passphrase: PASS })
    expect(b.vault.getSnapshot().notes[0]).toMatchObject({ title: 'From laptop', text: 'hello phone' })
    await b.vault.lock()
    await b.vault.unlock({ recoveryKey: recovery })
    expect(b.vault.getSnapshot().notes).toHaveLength(1)
  })

  it('two devices setting up at once end with ONE vault, and the loser is told', async () => {
    const a = await device('a')
    const b = await device('b')
    const setupA = await a.vault.prepareSetup(PASS)
    const setupB = await b.vault.prepareSetup('a different passphrase')
    await setupA.commit()
    await expect(setupB.commit()).rejects.toThrow(/already have a vault/)
    expect(b.vault.getSnapshot().status).toBe('locked')
    await b.vault.unlock({ passphrase: PASS })
    expect(b.vault.unlocked).toBe(true)
    const rows = await cloud.prepare('SELECT COUNT(*) AS n FROM vault_keys').first<{ n: number }>()
    expect(rows!.n).toBe(1)
  })

  it('a passphrase changed on one device unlocks on another that has not synced yet', async () => {
    const a = await device('a')
    await setUp(a)
    await write(a, 'Old note', 'still readable')
    await a.sync()
    const b = await device('b')
    await b.sync()

    await a.vault.changePassphrase({ passphrase: PASS }, 'a brand new passphrase')
    // b still holds the old wrapped key. It must look for a newer one before saying "wrong".
    await b.vault.unlock({ passphrase: 'a brand new passphrase' })
    expect(b.vault.getSnapshot().notes[0].text).toBe('still readable')
    await b.vault.lock()
    await expect(b.vault.unlock({ passphrase: PASS })).rejects.toMatchObject({ reason: 'wrong-secret' })
  })

  it('refuses a stale passphrase change instead of overwriting a newer one', async () => {
    const a = await device('a')
    await setUp(a)
    await a.sync()
    const b = await device('b')
    await b.sync()
    await a.vault.changePassphrase({ passphrase: PASS }, 'first change of passphrase')
    await expect(b.vault.changePassphrase({ passphrase: PASS }, 'second change from stale device')).rejects.toThrow(/at the same time/)
    await a.vault.lock()
    await a.vault.unlock({ passphrase: 'first change of passphrase' })
  })

  it('keeps both versions when two devices edit the same note, even if one is locked when the conflict is found', async () => {
    const a = await device('a')
    await setUp(a)
    const id = await write(a, 'Plan', 'original')
    await a.sync()
    const b = await device('b')
    await b.sync()
    await b.vault.unlock({ passphrase: PASS })

    a.vault.edit(id, { text: 'edited on A' })
    await a.vault.flush()
    b.vault.edit(id, { text: 'edited on B' })
    await b.vault.flush()
    await a.sync()
    await b.vault.lock() // the conflict will be found while B is locked
    await b.sync()
    expect(b.vault.getSnapshot().notes).toEqual([])

    await b.vault.unlock({ passphrase: PASS })
    const texts = b.vault.getSnapshot().notes.map((n) => `${n.title}|${n.text}`).sort()
    expect(texts).toEqual(['Plan (Conflicted copy)|edited on B', 'Plan|edited on A'])
    // And the copy syncs like any other note.
    await b.sync()
    await a.sync()
    await a.vault.lock()
    await a.vault.unlock({ passphrase: PASS })
    expect(a.vault.getSnapshot().notes).toHaveLength(2)
  })

  it('a reset on one device removes the old vault everywhere, including work that was waiting to upload', async () => {
    const a = await device('a')
    await setUp(a)
    await write(a, 'Before reset', 'old secret')
    await a.sync()
    const b = await device('b')
    await b.sync()
    await b.vault.unlock({ passphrase: PASS })
    await write(b, 'Offline on B', 'never uploaded') // queued, under the old key

    const reset = await a.vault.reset('a fresh start passphrase')
    await reset.commit()
    expect(a.vault.getSnapshot().notes).toEqual([])

    await b.sync()
    expect(b.vault.getSnapshot()).toMatchObject({ status: 'locked', notes: [] })
    expect(b.vault.getSnapshot().message).toMatch(/reset/)
    expect(await getAllRecords(b.db, 'vault_items')).toEqual([])
    expect((await cloud.prepare('SELECT COUNT(*) AS n FROM vault_items').first<{ n: number }>())!.n).toBe(0)
    await expect(b.vault.unlock({ passphrase: PASS })).rejects.toMatchObject({ reason: 'wrong-secret' })
    await b.vault.unlock({ passphrase: 'a fresh start passphrase' })
    expect(b.vault.getSnapshot().notes).toEqual([])
  })

  it('a new recovery key retires the old one on every device', async () => {
    const a = await device('a')
    const oldRecovery = await setUp(a)
    await a.sync()
    const fresh = await a.vault.newRecoveryKey(PASS)
    const b = await device('b')
    await b.sync()
    await expect(b.vault.unlock({ recoveryKey: oldRecovery })).rejects.toMatchObject({ reason: 'wrong-secret' })
    await b.vault.unlock({ recoveryKey: fresh })
    expect(b.vault.unlocked).toBe(true)
  })
})

describe('while the vault stays unlocked', () => {
  const texts = (d: Awaited<ReturnType<typeof device>>) => d.vault.getSnapshot().notes.map((n) => `${n.title}|${n.text}`).sort()

  it('keeps both versions when another device\'s edit arrives while this one has unsaved typing', async () => {
    const a = await device('a')
    await setUp(a)
    const id = await write(a, 'Plan', 'original')
    await a.sync()
    const b = await device('b')
    await b.sync()
    await b.vault.unlock({ passphrase: PASS })

    b.vault.edit(id, { text: 'typing on B, not saved yet' })
    a.vault.edit(id, { text: 'edited on A' })
    await a.vault.flush()
    await a.sync()
    await b.sync() // B adopts A's version while its draft is still pending
    await b.vault.flush()

    expect(texts(b)).toEqual(['Plan (Conflicted copy)|typing on B, not saved yet', 'Plan|edited on A'])
  })

  it('shows a sync conflict on an unlocked device straight away, without locking and unlocking', async () => {
    const a = await device('a')
    await setUp(a)
    const id = await write(a, 'Plan', 'original')
    await a.sync()
    const b = await device('b')
    await b.sync()
    await b.vault.unlock({ passphrase: PASS })

    a.vault.edit(id, { text: 'edited on A' })
    await a.vault.flush()
    b.vault.edit(id, { text: 'edited on B' })
    await b.vault.flush()
    await a.sync()
    await b.sync()
    expect(texts(b)).toEqual(['Plan (Conflicted copy)|edited on B', 'Plan|edited on A'])
    expect(b.vault.getSnapshot().parked).toBe(0)
  })

  it('does not lose an earlier parked copy when a second conflict hits the same note while locked', async () => {
    const a = await device('a')
    await setUp(a)
    const id = await write(a, 'Plan', 'original')
    await a.sync()
    const b = await device('b')
    await b.sync()
    await b.vault.unlock({ passphrase: PASS })

    for (const round of ['one', 'two']) {
      a.vault.edit(id, { text: `A says ${round}` })
      await a.vault.flush()
      b.vault.edit(id, { text: `B says ${round}` })
      await b.vault.flush()
      await a.sync()
      await b.vault.lock()
      await b.sync() // conflict found while locked
      if (round === 'one') await b.vault.unlock({ passphrase: PASS }) // brings B back to the latest, to edit again
      if (round === 'one') await b.sync()
    }
    // Round two's conflict is parked while round one's copy already became a note. Neither may be lost.
    expect(b.vault.getSnapshot().parked).toBe(1)
    await b.vault.unlock({ passphrase: PASS })
    const all = texts(b)
    expect(all).toContain('Plan|A says two')
    expect(all.filter((t) => t.includes('(Conflicted copy)')).map((t) => t.split('|')[1]).sort()).toEqual(['B says one', 'B says two'])
  })

  it('saves at least every few seconds while someone keeps typing', async () => {
    const a = await device('a')
    await setUp(a)
    const note = await a.vault.create()
    const stored = async () => (await getAllRecords<{ id: string; ct: string }>(a.db, 'vault_items')).find((i) => i.id === note.id)!.ct
    const initial = await stored()
    a.vault.edit(note.id, { text: 'first' })
    clock += 2400
    a.vault.edit(note.id, { text: 'first and more' }) // near the maximum wait, so it saves sooner than the usual pause
    await new Promise((r) => setTimeout(r, 450))
    expect(await stored()).not.toBe(initial)
  })

  it('removes a blank note that already uploaded, so it does not come back', async () => {
    const a = await device('a')
    await setUp(a)
    const note = await a.vault.create()
    await a.sync() // uploaded while still blank
    await a.vault.discardIfBlank(note.id)
    await a.vault.lock()
    await a.vault.unlock({ passphrase: PASS })
    expect(a.vault.getSnapshot().notes).toEqual([])
  })

  it('does not offer setup when a sync did not actually run', async () => {
    online = false
    const a = await device('a')
    online = true
    expect(a.vault.getSnapshot().status).toBe('needs-connection')
    await a.vault.resolve()
    expect(a.vault.getSnapshot().status).toBe('no-vault')
  })
})

describe('plaintext never persists', () => {
  it('leaves the marker nowhere on the device, in the cloud, or in a backup export', async () => {
    const MARKER = 'ZEBRA-MARKER-4471'
    const a = await device('a')
    await setUp(a, `${MARKER}-passphrase`)
    const id = await write(a, `${MARKER} title`, `${MARKER} body text`)
    a.vault.edit(id, { text: `${MARKER} edited body` })
    await a.vault.flush()
    await a.sync()
    await a.vault.lock()
    await a.vault.unlock({ passphrase: `${MARKER}-passphrase` })

    const stores = ['notes', 'folders', 'tasks', 'vault_items', 'vault_conflicts', 'outbox', 'sync_meta'] as const
    const dump: unknown[] = []
    for (const store of stores) dump.push(await getAllRecords(a.db, store as never))
    const cloudRows = [
      ...((await cloud.prepare('SELECT * FROM vault_items').all()).results as unknown[]),
      ...((await cloud.prepare('SELECT * FROM vault_keys').all()).results as unknown[]),
    ]
    const exported = await a.vault.exportEncrypted()
    const haystack = JSON.stringify([dump, cloudRows, exported, Object.entries(globalThis.localStorage ?? {})])
    expect(haystack).not.toContain(MARKER)
    expect(haystack.length).toBeGreaterThan(200) // the scan really looked at something
  })
})
