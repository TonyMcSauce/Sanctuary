import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { closeAllDatabases } from '@/services/local'
import { NotesStore } from './store'
import type { DocJSON } from './types'

const doc = (text: string): DocJSON => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
let store: NotesStore

beforeEach(async () => {
  store = new NotesStore('user-1')
  await store.init()
})
afterEach(async () => {
  store.dispose()
  await closeAllDatabases()
  globalThis.indexedDB = new IDBFactory()
})

describe('saving notes', () => {
  it('saves content, bumps version and derives plain text', async () => {
    const n = await store.createNote()
    const res = await store.saveContent(n.id, { title: 'Hi', content: doc('Body text') }, n.edit_id)
    expect(res.status).toBe('saved')
    const saved = store.getNote(n.id)!
    expect(saved.version).toBe(2)
    expect(saved.content_rev).toBe(2)
    expect(saved.plain_text).toContain('Body text')
  })

  it('keeps an edit made on a stale copy as a Conflicted copy instead of overwriting', async () => {
    const n = await store.createNote()
    await store.saveContent(n.id, { title: 'Original', content: doc('from tab 2') }, n.edit_id) // other tab saved
    const res = await store.saveContent(n.id, { title: 'Mine', content: doc('from tab 1') }, n.edit_id) // stale
    expect(res.status).toBe('conflict')
    expect(store.getNote(n.id)!.plain_text).toContain('from tab 2')
    const copies = store.getSnapshot().notes.filter((x) => x.title.includes('Conflicted copy'))
    expect(copies).toHaveLength(1)
    expect(copies[0].plain_text).toContain('from tab 1')
  })

  it('saving note A then switching to B never writes A content into B', async () => {
    const a = await store.createNote()
    const b = await store.createNote()
    await Promise.all([
      store.saveContent(a.id, { title: 'A', content: doc('alpha') }, a.edit_id),
      store.saveContent(b.id, { title: 'B', content: doc('beta') }, b.edit_id),
    ])
    expect(store.getNote(a.id)!.plain_text).toBe('alpha')
    expect(store.getNote(b.id)!.plain_text).toBe('beta')
  })

  it('favouriting or tagging does not make the open editor conflict on its next save', async () => {
    const n = await store.createNote()
    await store.setFavourite(n.id, true)
    await store.addTag(n.id, 'x')
    await store.moveNote(n.id, null)
    const res = await store.saveContent(n.id, { title: 'still mine', content: doc('typed after') }, n.edit_id)
    expect(res.status).toBe('saved')
    expect(store.getSnapshot().notes.some((x) => x.title.includes('Conflicted'))).toBe(false)
  })

  it('metadata changes do not lose content', async () => {
    const n = await store.createNote()
    await store.saveContent(n.id, { title: 'T', content: doc('keep') }, n.edit_id)
    await store.setFavourite(n.id, true)
    await store.addTag(n.id, '#Work Stuff')
    const after = store.getNote(n.id)!
    expect(after.plain_text).toBe('keep')
    expect(after.favourite).toBe(true)
    expect(after.tags).toEqual(['work-stuff'])
  })
})

describe('discard and trash', () => {
  it('discards a never-used note but never one with content', async () => {
    const blank = await store.createNote()
    const used = await store.createNote()
    await store.saveContent(used.id, { title: 'x', content: doc('y') }, used.edit_id)
    expect(await store.discardIfBlank(blank.id)).toBe(true)
    expect(await store.discardIfBlank(used.id)).toBe(false)
    expect(store.getNote(used.id)).toBeDefined()
  })

  it('trash, restore and delete forever', async () => {
    const n = await store.createNote({ title: 'T' })
    await store.trashNote(n.id)
    expect(store.getNote(n.id)!.deleted_at).not.toBeNull()
    await store.restoreNote(n.id)
    expect(store.getNote(n.id)!.deleted_at).toBeNull()
    await store.trashNote(n.id)
    expect(await store.emptyTrash()).toBe(1)
    expect(store.getNote(n.id)).toBeUndefined()
  })
})

describe('folders', () => {
  it('rejects moving a folder into its own child', async () => {
    const a = (await store.createFolder('A'))!
    const b = (await store.createFolder('B', a.id))!
    expect(await store.moveFolder(a.id, b.id)).toBe(false)
    expect(store.getSnapshot().folders.find((f) => f.id === a.id)!.parent_id).toBeNull()
  })

  it('deleting a folder moves its notes and subfolders up to the parent', async () => {
    const a = (await store.createFolder('A'))!
    const b = (await store.createFolder('B', a.id))!
    const c = (await store.createFolder('C', b.id))!
    const n = await store.createNote({ folder_id: b.id, title: 'inside' })
    await store.deleteFolder(b.id)
    const snap = store.getSnapshot()
    expect(snap.folders.find((f) => f.id === b.id)!.deleted_at).not.toBeNull()
    expect(snap.folders.find((f) => f.id === c.id)!.parent_id).toBe(a.id)
    expect(snap.notes.find((x) => x.id === n.id)!.folder_id).toBe(a.id)
  })
})

describe('persistence', () => {
  it('a fresh store for the same account sees saved notes after a reload', async () => {
    const n = await store.createNote({ title: 'Persist me' })
    store.dispose()
    const again = new NotesStore('user-1')
    await again.init()
    expect(again.getNote(n.id)?.title).toBe('Persist me')
    again.dispose()
  })
  it('another account sees nothing', async () => {
    await store.createNote({ title: 'Private' })
    const other = new NotesStore('user-2')
    await other.init()
    expect(other.getSnapshot().notes).toEqual([])
    other.dispose()
  })
})
