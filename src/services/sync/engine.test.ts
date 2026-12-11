import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { handleApi } from '../../../worker/handler'
import { createVerifier } from '../../../worker/auth'
import { createKeys, createTestDb, fakeBucket, PROJECT } from '../../../worker/test-utils'
import { NotesStore } from '@/modules/notes/store'
import { BookmarksStore } from '@/modules/library/bookmarks/store'
import { FilesStore } from '@/modules/library/files/store'
import { TasksStore } from '@/modules/tasks/store'
import type { DocJSON } from '@/modules/notes/types'
import { closeAllDatabases } from '@/services/local'
import { SyncEngine } from './engine'

const doc = (t: string): DocJSON => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] })

let cloud: D1Database
let keys: Awaited<ReturnType<typeof createKeys>>
let online = true
let apiMode: 'api' | 'html' | 'pull500' = 'api'
let kv = fakeBucket()
/** Off means the cloud has no file storage yet, as before file storage is switched on. */
let kvOn = true
const opened: (NotesStore | TasksStore | BookmarksStore | FilesStore)[] = []

async function device(name: string, uid = 'user-a') {
  const store = new NotesStore(uid, name)
  const tasks = new TasksStore(uid, name)
  const bookmarks = new BookmarksStore(uid, name)
  const files = new FilesStore(uid, name)
  opened.push(store, tasks, bookmarks, files)
  await store.init()
  await tasks.init()
  await bookmarks.init()
  await files.init()
  const verify = createVerifier(PROJECT, async () => keys.publicKey)
  const engine = new SyncEngine({
    uid,
    getDb: () => store.database,
    getToken: async () => keys.sign({ sub: uid }),
    onChanged: async () => {
      await store.refresh()
      await tasks.refresh()
      await bookmarks.refresh()
      await files.refresh()
    },
    isOnline: () => online,
    fetchFn: (async (path: string, init: RequestInit) => {
      if (apiMode === 'html') return new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })
      if (apiMode === 'pull500' && path.startsWith('/api/sync/pull')) return new Response('{"error":"server_error"}', { status: 500, headers: { 'content-type': 'application/json' } })
      return handleApi(new Request(`https://x.test${path}`, init), cloud, verify, kvOn ? kv.bucket : undefined)
    }) as typeof fetch,
  })
  files.download = (id) => engine.downloadFile(id)
  files.onLocalWrite = null
  return { store, tasks, bookmarks, files, engine, sync: () => engine.syncNow() }
}

beforeEach(async () => {
  cloud = createTestDb()
  keys = await createKeys()
  online = true
  apiMode = 'api'
  kv = fakeBucket()
  kvOn = true
})
afterEach(async () => {
  opened.splice(0).forEach((s) => s.dispose())
  await closeAllDatabases()
  globalThis.indexedDB = new IDBFactory()
})

describe('tasks and journal across devices', () => {
  it('a task made on one device appears on the other', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const t = (await phone.tasks.create({ title: 'Call Sam', due_date: '2026-03-05', priority: 2 }))!
    await phone.sync(); await laptop.sync()
    expect(laptop.tasks.getTask(t.id)).toMatchObject({ title: 'Call Sam', due_date: '2026-03-05', priority: 2 })
  })

  it('completing on one device while renaming on another keeps both changes', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const t = (await phone.tasks.create({ title: 'Old name' }))!
    await phone.sync(); await laptop.sync()
    await phone.tasks.setCompleted(t.id, true)
    await laptop.tasks.edit(t.id, { title: 'New name' })
    await phone.sync(); await laptop.sync(); await phone.sync()
    for (const d of [phone, laptop]) {
      const got = d.tasks.getTask(t.id)!
      expect(got.title).toBe('New name')
      expect(got.completed_at).not.toBeNull()
    }
  })

  it('deleting a task reaches the other device', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const t = (await phone.tasks.create({ title: 'Gone soon' }))!
    await phone.sync(); await laptop.sync()
    await phone.tasks.remove(t.id)
    await phone.sync(); await laptop.sync()
    expect(laptop.tasks.getTask(t.id)?.deleted_at).toBeTruthy()
  })

  it('tasks written offline wait in the queue and upload later', async () => {
    const phone = await device('phone')
    online = false
    await phone.tasks.create({ title: 'Offline task' })
    await phone.sync()
    expect(await phone.engine.pendingCount()).toBe(1)
    online = true
    await phone.sync()
    expect(await phone.engine.pendingCount()).toBe(0)
    const laptop = await device('laptop')
    await laptop.sync()
    expect(laptop.tasks.getSnapshot().tasks.map((x) => x.title)).toEqual(['Offline task'])
  })

  it('journal entries sync as notes of kind journal, and stay out of the notes list', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const j = await phone.store.createNote({ kind: 'journal', entry_date: '2026-03-05', mood: 'good', title: 'A good day' })
    await phone.store.createNote({ title: 'Plain note' })
    await phone.sync(); await laptop.sync()
    expect(laptop.store.getSnapshot().journal.map((n) => n.id)).toEqual([j.id])
    expect(laptop.store.getSnapshot().notes.map((n) => n.title)).toEqual(['Plain note'])
    expect(laptop.store.getNote(j.id)).toMatchObject({ kind: 'journal', entry_date: '2026-03-05', mood: 'good' })
  })

  it('changing the mood on one device while editing the text on another needs no conflict', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const j = await phone.store.createNote({ kind: 'journal', entry_date: '2026-03-05', title: 'Day' })
    await phone.store.saveContent(j.id, { title: 'Day', content: doc('morning') }, j.edit_id)
    await phone.sync(); await laptop.sync()
    await phone.store.updateMood(j.id, 'great')
    await laptop.store.saveContent(j.id, { title: 'Day', content: doc('morning and evening') }, laptop.store.getNote(j.id)!.edit_id)
    await phone.sync(); await laptop.sync(); await phone.sync()
    for (const d of [phone, laptop]) {
      expect(d.store.getSnapshot().journal).toHaveLength(1)
      expect(d.store.getSnapshot().journal[0]).toMatchObject({ mood: 'great', plain_text: 'morning and evening' })
    }
  })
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

describe('bookmarks across devices', () => {
  it('a bookmark saved on one device appears on the other', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const r = await phone.bookmarks.add({ url: 'example.com/read', title: 'Worth reading', note: 'for later', tags: ['reading'] })
    if (r.status !== 'added') throw new Error('expected added')
    await phone.sync(); await laptop.sync()
    expect(laptop.bookmarks.getBookmark(r.bookmark.id)).toMatchObject({ url: 'https://example.com/read', title: 'Worth reading', note: 'for later', tags: ['reading'] })
  })

  it('starring on one device while renaming on another keeps both changes', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const r = await phone.bookmarks.add({ url: 'https://example.com/', title: 'Old' })
    if (r.status !== 'added') throw new Error('expected added')
    await phone.sync(); await laptop.sync()
    await phone.bookmarks.setStarred(r.bookmark.id, true)
    await laptop.bookmarks.edit(r.bookmark.id, { title: 'New' })
    await phone.sync(); await laptop.sync(); await phone.sync()
    for (const d of [phone, laptop]) expect(d.bookmarks.getBookmark(r.bookmark.id)).toMatchObject({ starred: true, title: 'New' })
  })

  it('deleting reaches the other device, and offline saves upload later', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const r = await phone.bookmarks.add({ url: 'https://example.com/gone' })
    if (r.status !== 'added') throw new Error('expected added')
    await phone.sync(); await laptop.sync()
    await phone.bookmarks.remove(r.bookmark.id)
    await phone.sync(); await laptop.sync()
    expect(laptop.bookmarks.getBookmark(r.bookmark.id)?.deleted_at).toBeTruthy()

    online = false
    await phone.bookmarks.add({ url: 'https://example.com/offline' })
    await phone.sync()
    expect(laptop.bookmarks.getSnapshot().bookmarks.some((b) => b.url.endsWith('/offline'))).toBe(false)
    online = true
    await phone.sync(); await laptop.sync()
    expect(laptop.bookmarks.getSnapshot().bookmarks.some((b) => b.url === 'https://example.com/offline')).toBe(true)
  })

  it('one account never sees another account\'s bookmarks', async () => {
    const a = await device('a-phone', 'user-a')
    const b = await device('b-phone', 'user-b')
    await a.bookmarks.add({ url: 'https://example.com/private' })
    await a.sync(); await b.sync()
    expect(b.bookmarks.getSnapshot().bookmarks).toEqual([])
  })
})

describe('failure reason', () => {
  it('shows which status the server answered with', async () => {
    const a = await device('phone')
    apiMode = 'pull500'
    await a.sync()
    const snap = a.engine.getSnapshot()
    expect(snap.status).toBe('error')
    expect(snap.message).toContain('status 500')
    a.engine.stop()
  })
})

const pdf = (text = 'hello') => Object.assign(new Blob([text], { type: 'application/pdf' }), { name: 'Lease.pdf' })
const textOf = async (bytes: ArrayBuffer) => new TextDecoder().decode(bytes)

describe('files across devices', () => {
  it('details and bytes saved on one device reach the other', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const r = await phone.files.add(pdf('lease text'))
    if (r.status !== 'added') throw new Error('expected added')
    expect(phone.files.isWaiting(r.file.id)).toBe(true)
    await phone.sync(); await laptop.sync()
    expect(phone.files.isWaiting(r.file.id)).toBe(false)
    expect(laptop.files.getFile(r.file.id)).toMatchObject({ name: 'Lease.pdf', content_type: 'application/pdf', size: 10 })
    // The laptop has the details but not the bytes yet. Opening fetches them and keeps a copy.
    const got = await laptop.files.getBytes(r.file.id)
    expect(got && (await textOf(got.bytes))).toBe('lease text')
    online = false
    const again = await laptop.files.getBytes(r.file.id)
    expect(again && (await textOf(again.bytes))).toBe('lease text')
  })

  it('a file added offline waits in the queue and uploads once a connection returns', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    online = false
    const r = await phone.files.add(pdf('offline bytes'))
    if (r.status !== 'added') throw new Error('expected added')
    await phone.sync()
    expect(phone.files.isWaiting(r.file.id)).toBe(true)
    expect(await phone.engine.pendingCount()).toBe(2) // its details and its bytes
    online = true
    await phone.sync(); await laptop.sync()
    expect(await phone.engine.pendingCount()).toBe(0)
    expect(phone.files.isWaiting(r.file.id)).toBe(false)
    const got = await laptop.files.getBytes(r.file.id)
    expect(got && (await textOf(got.bytes))).toBe('offline bytes')
  })

  it('waits patiently, and says why, while the cloud has no file storage', async () => {
    const phone = await device('phone')
    kvOn = false
    const r = await phone.files.add(pdf())
    if (r.status !== 'added') throw new Error('expected added')
    await phone.sync()
    expect(phone.engine.getSnapshot()).toMatchObject({ status: 'idle', message: expect.stringContaining('not switched on yet') })
    expect(phone.files.isWaiting(r.file.id)).toBe(true)
    expect((await phone.files.getBytes(r.file.id))?.bytes.byteLength).toBe(5) // still opens from this device
    kvOn = true
    await phone.sync()
    expect(phone.files.isWaiting(r.file.id)).toBe(false)
    expect(phone.engine.getSnapshot().message).toBeNull()
    expect([...kv.store.keys()]).toEqual([`u/user-a/${r.file.id}`])
  })

  it('renaming on one device while starring on another keeps both changes', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const r = await phone.files.add(pdf())
    if (r.status !== 'added') throw new Error('expected added')
    await phone.sync(); await laptop.sync()
    await phone.files.setStarred(r.file.id, true)
    await laptop.files.rename(r.file.id, 'Signed lease.pdf')
    await phone.sync(); await laptop.sync(); await phone.sync()
    for (const d of [phone, laptop]) expect(d.files.getFile(r.file.id)).toMatchObject({ starred: true, name: 'Signed lease.pdf' })
  })

  it('deleting reaches the other device', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const r = await phone.files.add(pdf())
    if (r.status !== 'added') throw new Error('expected added')
    await phone.sync(); await laptop.sync()
    await phone.files.remove(r.file.id)
    await phone.sync(); await laptop.sync()
    expect(laptop.files.getFile(r.file.id)?.deleted_at).toBeTruthy()
  })

  it("one account never reaches another account's file bytes", async () => {
    const a = await device('a-phone', 'user-a')
    const b = await device('b-phone', 'user-b')
    const r = await a.files.add(pdf('private'))
    if (r.status !== 'added') throw new Error('expected added')
    await a.sync(); await b.sync()
    expect(b.files.getFile(r.file.id)).toBeUndefined()
    await expect(b.engine.downloadFile(r.file.id)).rejects.toThrow()
  })

  it('does not stop other changes from syncing when a file upload is refused', async () => {
    const phone = await device('phone')
    const note = await phone.store.createNote({ title: 'Still syncs' })
    await phone.files.add(pdf())
    kvOn = false
    await phone.sync()
    expect((await phone.engine.allNotes()).some((n) => n.id === note.id)).toBe(true)
    expect(await phone.engine.pendingCount()).toBe(1) // only the waiting bytes remain
  })

  it('attaching to a note on one device shows on the other, and detaching follows', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const note = await phone.store.createNote({ title: 'Trip plan' })
    const r = await phone.files.add(pdf())
    if (r.status !== 'added') throw new Error('expected added')
    await phone.sync(); await laptop.sync()
    await phone.files.attachTo(r.file.id, note.id)
    await phone.sync(); await laptop.sync()
    expect(laptop.files.getFile(r.file.id)?.note_id).toBe(note.id)
    expect(laptop.store.getNote(note.id)?.title).toBe('Trip plan')
    await laptop.files.attachTo(r.file.id, null)
    await laptop.sync(); await phone.sync()
    expect(phone.files.getFile(r.file.id)?.note_id).toBeNull()
  })

  it('a file added onto a note from the start arrives attached', async () => {
    const phone = await device('phone')
    const laptop = await device('laptop')
    const note = await phone.store.createNote({ title: 'Receipts' })
    const r = await phone.files.add(pdf('bill'), { note_id: note.id })
    if (r.status !== 'added') throw new Error('expected added')
    await phone.sync(); await laptop.sync()
    expect(laptop.files.getFile(r.file.id)).toMatchObject({ note_id: note.id, name: 'Lease.pdf' })
  })
})
