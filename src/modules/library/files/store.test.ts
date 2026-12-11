import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { closeAllDatabases, getOutbox, getRecord, openUserDatabase } from '@/services/local'
import { MAX_FILE_BYTES } from '@/services/sync/protocol'
import { FilesStore } from './store'
import type { FileBlob } from './types'

let store: FilesStore
beforeEach(async () => {
  store = new FilesStore('user-1')
  await store.init()
})
afterEach(async () => {
  store.dispose()
  await closeAllDatabases()
  globalThis.indexedDB = new IDBFactory()
})

const pic = (name = 'Beach.PNG', size = 100, type = 'image/png') => Object.assign(new Blob([new Uint8Array(size).fill(3)], { type }), { name })

describe('adding files', () => {
  it('saves the details and the bytes together and queues both for upload', async () => {
    const res = await store.add(pic())
    expect(res.status).toBe('added')
    if (res.status !== 'added') return
    expect(res.file).toMatchObject({ name: 'Beach.PNG', content_type: 'image/png', size: 100, starred: false, note_id: null, version: 1 })
    const db = await openUserDatabase('user-1')
    expect((await getOutbox(db)).map((e) => e.key).sort()).toEqual([`file_blobs:${res.file.id}`, `files:${res.file.id}`])
    const blob = await getRecord<FileBlob>(db, 'file_blobs', res.file.id)
    expect(blob).toMatchObject({ uploaded: false, type: 'image/png' })
    expect(blob?.bytes.byteLength).toBe(100)
    expect(store.getSnapshot().waiting).toEqual([res.file.id])
  })

  it('tidies the name and the type before anything is stored', async () => {
    const res = await store.add(pic('C:\\fakepath\\Trip.png', 10, 'IMAGE/PNG; x=y'))
    if (res.status !== 'added') throw new Error('expected added')
    expect(res.file).toMatchObject({ name: 'Trip.png', content_type: 'image/png' })
    const odd = await store.add(pic('data.bin', 10, 'not a type'))
    if (odd.status !== 'added') throw new Error('expected added')
    expect(odd.file.content_type).toBe('application/octet-stream')
  })

  it('refuses a file that is too big, saying how big it is and what the limit is', async () => {
    // A stand in that reports a huge size. Reading its bytes would fail the test, so this also proves nothing is read.
    const huge = { name: 'Movie.mov', size: MAX_FILE_BYTES + 1, type: 'video/quicktime', arrayBuffer: async () => { throw new Error('should not be read') } } as unknown as Blob & { name: string }
    const res = await store.add(huge)
    expect(res.status).toBe('too_large')
    if (res.status === 'too_large') expect(res.message).toMatch(/Movie\.mov is 25 MB\. Files can be up to 25 MB\./)
    expect(store.getSnapshot().files).toHaveLength(0)
    expect(await getOutbox(await openUserDatabase('user-1'))).toHaveLength(0)
  })

  it('refuses an empty file with a clear reason', async () => {
    const res = await store.add(pic('Empty.txt', 0, 'text/plain'))
    expect(res).toMatchObject({ status: 'empty', message: 'Empty.txt is empty, so there is nothing to save.' })
    expect(store.getSnapshot().files).toHaveLength(0)
  })
})

describe('changing files', () => {
  it('renames, stars, tags, attaches, deletes and restores, bumping the version each time', async () => {
    const res = await store.add(pic())
    if (res.status !== 'added') throw new Error('expected added')
    const id = res.file.id
    await store.rename(id, '  Beach day.png ')
    await store.setStarred(id, true)
    await store.edit(id, { tags: ['#Holiday', 'holiday', 'Sun'] })
    await store.attachTo(id, 'note-9')
    expect(store.getFile(id)).toMatchObject({ name: 'Beach day.png', starred: true, tags: ['holiday', 'sun'], note_id: 'note-9', version: 5 })
    await store.remove(id)
    expect(store.getFile(id)?.deleted_at).toBeTruthy()
    expect(store.exportData()).toHaveLength(0)
    await store.restore(id)
    expect(store.getFile(id)?.deleted_at).toBeNull()
  })

  it('keeps the old name when a rename leaves nothing', async () => {
    const res = await store.add(pic('Keep.png'))
    if (res.status !== 'added') throw new Error('expected added')
    await store.rename(res.file.id, '   ')
    expect(store.getFile(res.file.id)?.name).toBe('Keep.png')
  })

  it('two quick edits never undo each other', async () => {
    const res = await store.add(pic())
    if (res.status !== 'added') throw new Error('expected added')
    await Promise.all([store.setStarred(res.file.id, true), store.rename(res.file.id, 'New.png')])
    expect(store.getFile(res.file.id)).toMatchObject({ starred: true, name: 'New.png' })
  })
})

describe('attachments', () => {
  it('adds a file straight onto a note, then detaches and reattaches it', async () => {
    const res = await store.add(pic('Receipt.png'), { note_id: 'note-1' })
    if (res.status !== 'added') throw new Error('expected added')
    expect(res.file.note_id).toBe('note-1')
    await store.attachTo(res.file.id, null)
    expect(store.getFile(res.file.id)?.note_id).toBeNull()
    await store.attachTo(res.file.id, 'note-2')
    expect(store.getFile(res.file.id)).toMatchObject({ note_id: 'note-2', version: 3 })
  })

  it('keeps the bytes and the file when it is detached', async () => {
    const res = await store.add(pic('Keep.png', 9), { note_id: 'note-1' })
    if (res.status !== 'added') throw new Error('expected added')
    await store.attachTo(res.file.id, null)
    expect((await store.getBytes(res.file.id))?.bytes.byteLength).toBe(9)
    expect(store.exportData().map((f) => f.id)).toContain(res.file.id)
  })
})

describe('opening files', () => {
  it('knows whether the bytes are already on this device', async () => {
    const res = await store.add(pic('A.png', 7))
    if (res.status !== 'added') throw new Error('expected added')
    expect(await store.hasLocal(res.file.id)).toBe(true)
    expect(await store.hasLocal('not-here-0001')).toBe(false)
  })

  it('never hands out a page type: only safe types keep their type in the blob', async () => {
    const urls: Blob[] = []
    const real = URL.createObjectURL
    URL.createObjectURL = (b: Blob | MediaSource) => (urls.push(b as Blob), 'blob:test')
    try {
      const html = await store.add(pic('page.html', 12, 'text/html'))
      const png = await store.add(pic('a.png', 12, 'image/png'))
      if (html.status !== 'added' || png.status !== 'added') throw new Error('expected added')
      expect(await store.open(html.file.id)).toMatchObject({ inline: false, type: 'application/octet-stream' })
      expect(await store.open(png.file.id)).toMatchObject({ inline: true, type: 'image/png' })
      expect(urls.map((b) => b.type)).toEqual(['application/octet-stream', 'image/png'])
    } finally {
      URL.createObjectURL = real
    }
  })

  it('opens from this device without any network', async () => {
    const res = await store.add(pic('A.png', 7))
    if (res.status !== 'added') throw new Error('expected added')
    expect((await store.getBytes(res.file.id))?.bytes.byteLength).toBe(7)
  })

  it('says it has nothing when the bytes are not here and cannot be fetched', async () => {
    expect(await store.getBytes('some-other-file')).toBeNull()
    store.download = async () => {
      throw new Error('offline')
    }
    expect(await store.getBytes('some-other-file')).toBeNull()
  })

  it('keeps a copy it downloaded, so the next open needs no network', async () => {
    let calls = 0
    store.download = async (id) => {
      calls++
      const bytes = new Uint8Array([1, 2, 3]).buffer
      await store.keepDownloaded(id, bytes, 'image/png')
      return { bytes, type: 'image/png' }
    }
    await store.getBytes('remote-file-1')
    await store.getBytes('remote-file-1')
    expect(calls).toBe(1)
    expect(store.getSnapshot().waiting).toEqual([]) // a downloaded copy never needs uploading
  })
})
