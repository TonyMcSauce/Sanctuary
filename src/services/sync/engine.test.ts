import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { handleApi } from '../../../worker/handler'
import { createVerifier } from '../../../worker/auth'
import { createKeys, createTestDb, PROJECT } from '../../../worker/test-utils'
import { NotesStore } from '@/modules/notes/store'
import type { DocJSON } from '@/modules/notes/types'
import { closeAllDatabases } from '@/services/local'
import { SyncEngine } from './engine'

const doc = (t: string): DocJSON => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] })

let cloud: D1Database
let keys: Awaited<ReturnType<typeof createKeys>>
let online = true
let apiMode: 'api' | 'html' = 'api'
const opened: NotesStore[] = []

async function device(name: string, uid = 'user-a') {
  const store = new NotesStore(uid, name)
  opened.push(store)
  await store.init()
  const verify = createVerifier(PROJECT, async () => keys.publicKey)
  const engine = new SyncEngine({
    uid,
    getDb: () => store.database,
    getToken: async () => keys.sign({ sub: uid }),
    onChanged: () => store.refresh(),
    isOnline: () => online,
    fetchFn: (async (path: string, init: RequestInit) => {
      if (apiMode === 'html') return new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })
      return handleApi(new Request(`https://x.test${path}`, init), cloud, verify)
    }) as typeof fetch,
  })
  return { store, engine, sync: () => engine.syncNow() }
}

beforeEach(async () => {
  cloud = createTestDb()
  keys = await createKeys()
  online = true
  apiMode = 'api'
})
afterEach(async () => {
  opened.splice(0).forEach((s) => s.dispose())
  await closeAllDatabases()
  globalThis.indexedDB = new IDBFactory()
})

describe('two devices, one account', () => {
  it('a note made on one device appears on the other', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const n = await phone.store.createNote({ title: 'Hello' })
    await phone.store.saveContent(n.id, { title: 'Hello', content: doc('from phone') }, n.edit_id)
    await phone.sync()
    await laptop.sync()
    expect(laptop.store.getNote(n.id)).toMatchObject({ title: 'Hello', plain_text: 'from phone' })
    expect(await phone.engine.pendingCount()).toBe(0)
  })

  it('keeps both texts when two devices edit the same note, and nothing is lost', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const n = await phone.store.createNote({ title: 'Shared' })
    await phone.store.saveContent(n.id, { title: 'Shared', content: doc('start') }, n.edit_id)
    await phone.sync(); await laptop.sync()
    const laptopNote = laptop.store.getNote(n.id)!
    // both edit while apart
    await phone.store.saveContent(n.id, { title: 'Shared', content: doc('phone edit') }, phone.store.getNote(n.id)!.edit_id)
    await laptop.store.saveContent(n.id, { title: 'Shared', content: doc('laptop edit') }, laptopNote.edit_id)
    await phone.sync()
    await laptop.sync()
    const texts = laptop.store.getSnapshot().notes.map((x) => x.plain_text).sort()
    expect(texts).toEqual(['laptop edit', 'phone edit'])
    expect(laptop.store.getSnapshot().notes.some((x) => x.title.includes('Conflicted copy'))).toBe(true)
    await laptop.sync(); await phone.sync()
    expect(phone.store.getSnapshot().notes.map((x) => x.plain_text).sort()).toEqual(['laptop edit', 'phone edit'])
  })

  it('an editor holding the old text cannot overwrite the cloud text after a conflict, even if revision numbers match', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const n = await phone.store.createNote({ title: 'Shared' })
    await phone.store.saveContent(n.id, { title: 'Shared', content: doc('start') }, n.edit_id)
    await phone.sync(); await laptop.sync()
    const laptopOpen = laptop.store.getNote(n.id)! // what the laptop editor is holding
    await phone.store.saveContent(n.id, { title: 'Shared', content: doc('phone edit') }, phone.store.getNote(n.id)!.edit_id)
    await laptop.store.saveContent(n.id, { title: 'Shared', content: doc('laptop edit') }, laptopOpen.edit_id)
    const heldByEditor = laptop.store.getNote(n.id)!.edit_id
    const before = laptop.store.getSnapshot().remoteRev[n.id] ?? 0
    await phone.sync(); await laptop.sync()
    // the open editor must be told to reload...
    expect(laptop.store.getSnapshot().remoteRev[n.id] ?? 0).toBeGreaterThan(before)
    // ...and if it saves anyway with what it held, that must not replace the phone's text
    const res = await laptop.store.saveContent(n.id, { title: 'Shared', content: doc('laptop typed more') }, heldByEditor)
    expect(res.status).toBe('conflict')
    await laptop.sync(); await phone.sync(); await laptop.sync()
    for (const d of [phone, laptop]) expect(d.store.getSnapshot().notes.map((x) => x.plain_text)).toContain('phone edit')
  })

  it('a change pulled in by one tab refreshes the other tab on the same device', async () => {
    const phone = await device('phone')
    const tabOne = await device('laptop')
    const tabTwo = new NotesStore('user-a', 'laptop')
    opened.push(tabTwo)
    await tabTwo.init()
    const n = await phone.store.createNote({ title: 'From phone' })
    await phone.sync()
    await tabOne.sync()
    await new Promise((r) => setTimeout(r, 50))
    expect(tabTwo.getNote(n.id)?.title).toBe('From phone')
  })

  it('favouriting on one device while editing on another needs no conflict', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const n = await phone.store.createNote({ title: 'T' })
    await phone.store.saveContent(n.id, { title: 'T', content: doc('v1') }, n.edit_id)
    await phone.sync(); await laptop.sync()
    await phone.store.setFavourite(n.id, true)
    await laptop.store.saveContent(n.id, { title: 'T', content: doc('v2') }, laptop.store.getNote(n.id)!.edit_id)
    await phone.sync(); await laptop.sync(); await phone.sync()
    for (const d of [phone, laptop]) {
      const notes = d.store.getSnapshot().notes
      expect(notes).toHaveLength(1)
      expect(notes[0]).toMatchObject({ plain_text: 'v2', favourite: true })
    }
  })

  it('deleting for good reaches the other device and the note does not come back', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const n = await phone.store.createNote({ title: 'Doomed' })
    await phone.store.saveContent(n.id, { title: 'Doomed', content: doc('x') }, n.edit_id)
    await phone.sync(); await laptop.sync()
    expect(laptop.store.getNote(n.id)).toBeDefined()
    await phone.store.trashNote(n.id)
    await phone.store.deleteForever(n.id)
    await phone.sync(); await laptop.sync()
    expect(laptop.store.getNote(n.id)).toBeUndefined()
    await laptop.sync(); await phone.sync()
    expect(phone.store.getNote(n.id)).toBeUndefined()
  })

  it('folders sync and a deleted folder reaches the other device', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const f = (await phone.store.createFolder('Work'))!
    await phone.sync(); await laptop.sync()
    expect(laptop.store.getSnapshot().folders.map((x) => x.name)).toEqual(['Work'])
    await phone.store.deleteFolder(f.id)
    await phone.sync(); await laptop.sync()
    expect(laptop.store.getSnapshot().folders.find((x) => x.id === f.id)?.deleted_at).toBeTruthy()
  })

  it('writes made offline wait in the queue, then upload when back online', async () => {
    const phone = await device('phone')
    online = false
    const n = await phone.store.createNote({ title: 'Offline' })
    await phone.sync()
    expect(phone.engine.getSnapshot().status).toBe('offline')
    expect(await phone.engine.pendingCount()).toBe(1)
    online = true
    await phone.sync()
    expect(await phone.engine.pendingCount()).toBe(0)
    const laptop = await device('laptop')
    await laptop.sync()
    expect(laptop.store.getNote(n.id)?.title).toBe('Offline')
  })

  it('treats a missing API as "unavailable" and never blocks local writes', async () => {
    apiMode = 'html'
    const phone = await device('phone')
    await phone.sync()
    expect(phone.engine.getSnapshot().status).toBe('unavailable')
    const n = await phone.store.createNote({ title: 'Still works' })
    expect(phone.store.getNote(n.id)).toBeDefined()
    expect(await phone.engine.pendingCount()).toBe(1)
  })

  it('another account never sees these notes', async () => {
    const mine = await device('phone')
    await mine.store.createNote({ title: 'Private' })
    await mine.sync()
    const other = await device('phone', 'user-b')
    await other.sync()
    expect(other.store.getSnapshot().notes).toEqual([])
  })
})
