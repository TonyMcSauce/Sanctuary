import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { closeAllDatabases, getOutbox } from '@/services/local'
import { BookmarksStore } from './store'

let store: BookmarksStore
beforeEach(async () => {
  store = new BookmarksStore('user-1')
  await store.init()
})
afterEach(async () => {
  store.dispose()
  await closeAllDatabases()
  globalThis.indexedDB = new IDBFactory()
})

describe('saving bookmarks', () => {
  it('tidies the address, defaults the title to the site and queues an upload', async () => {
    const res = await store.add({ url: 'www.example.com/read?a=1', tags: ['#Reading', 'reading'] })
    expect(res.status).toBe('added')
    if (res.status !== 'added') return
    expect(res.bookmark).toMatchObject({ url: 'https://www.example.com/read?a=1', title: 'example.com', tags: ['reading'], starred: false, version: 1 })
    const db = await (await import('@/services/local')).openUserDatabase('user-1')
    expect((await getOutbox(db)).map((e) => e.key)).toContain(`bookmarks:${res.bookmark.id}`)
  })

  it('refuses anything that is not a web address and stores nothing', async () => {
    for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'file:///etc/passwd', '', 'https://u:p@example.com']) {
      expect((await store.add({ url: bad })).status).toBe('invalid')
    }
    expect(store.getSnapshot().bookmarks).toHaveLength(0)
  })

  it('does not save the same link twice', async () => {
    const first = await store.add({ url: 'https://example.com/a' })
    const again = await store.add({ url: 'example.com/a' })
    expect(again.status).toBe('existing')
    expect(store.getSnapshot().bookmarks).toHaveLength(1)
    if (first.status === 'added' && again.status === 'existing') expect(again.bookmark.id).toBe(first.bookmark.id)
  })

  it('allows saving a link again after the first was deleted', async () => {
    const first = await store.add({ url: 'https://example.com/a' })
    if (first.status !== 'added') throw new Error('expected added')
    await store.remove(first.bookmark.id)
    expect((await store.add({ url: 'https://example.com/a' })).status).toBe('added')
  })

  it('edits, stars, deletes and restores, bumping the version each time', async () => {
    const res = await store.add({ url: 'https://example.com/a', title: 'Old' })
    if (res.status !== 'added') throw new Error('expected added')
    const id = res.bookmark.id
    await store.edit(id, { title: 'New', note: 'why', tags: ['A', 'b'] })
    await store.setStarred(id, true)
    expect(store.getBookmark(id)).toMatchObject({ title: 'New', note: 'why', tags: ['a', 'b'], starred: true, version: 3 })
    await store.remove(id)
    expect(store.getBookmark(id)?.deleted_at).toBeTruthy()
    await store.restore(id)
    expect(store.getBookmark(id)?.deleted_at).toBeNull()
    expect(store.exportData()).toHaveLength(1)
  })

  it('enforces length limits and keeps a non empty title', async () => {
    const res = await store.add({ url: 'https://example.com/', title: 'x'.repeat(900), note: 'n'.repeat(5000) })
    if (res.status !== 'added') throw new Error('expected added')
    expect(res.bookmark.title).toHaveLength(300)
    expect(res.bookmark.note).toHaveLength(2000)
    await store.edit(res.bookmark.id, { title: '   ' })
    expect(store.getBookmark(res.bookmark.id)?.title).toBe('example.com')
  })
})
