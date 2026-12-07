import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { closeAllDatabases } from '@/services/local'
import { NoteSaver } from './autosave'
import { NotesStore } from './store'
import type { DocJSON } from './types'

const doc = (t: string): DocJSON => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] })
let store: NotesStore
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  store = new NotesStore('u')
  await store.init()
})
afterEach(async () => {
  vi.useRealTimers()
  store.dispose()
  await closeAllDatabases()
  globalThis.indexedDB = new IDBFactory()
})

describe('NoteSaver', () => {
  it('switching from note A to B inside the debounce window still saves A to A and B to B', async () => {
    const a = await store.createNote()
    const b = await store.createNote()
    const saverA = new NoteSaver(store, a.id, a.content_rev, () => {})
    saverA.update('A title', doc('alpha'))
    await saverA.flush() // what unmount does when the editor is keyed to another note
    const saverB = new NoteSaver(store, b.id, b.content_rev, () => {})
    saverB.update('B title', doc('beta'))
    await saverB.flush()
    expect(store.getNote(a.id)).toMatchObject({ title: 'A title', plain_text: 'alpha' })
    expect(store.getNote(b.id)).toMatchObject({ title: 'B title', plain_text: 'beta' })
  })

  it('a pending timer fires once and writes to its own note only', async () => {
    const a = await store.createNote()
    const b = await store.createNote()
    const saver = new NoteSaver(store, a.id, a.content_rev, () => {}, 100)
    saver.update('t', doc('only A'))
    await vi.advanceTimersByTimeAsync(150)
    await saver.flush()
    expect(store.getNote(a.id)!.plain_text).toBe('only A')
    expect(store.getNote(b.id)!.plain_text).toBe('')
  })

  it('rapid consecutive saves chain versions without false conflicts', async () => {
    const n = await store.createNote()
    const results: string[] = []
    const saver = new NoteSaver(store, n.id, n.content_rev, (r) => results.push(r.status), 10)
    saver.update('1', doc('one'))
    const first = saver.flush()
    saver.update('2', doc('two'))
    await Promise.all([first, saver.flush()])
    expect(results).toEqual(['saved', 'saved'])
    expect(store.getNote(n.id)!.plain_text).toBe('two')
  })
})
