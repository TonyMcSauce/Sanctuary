import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { closeAllDatabases, databaseName, openUserDatabase } from './db'
import { getAllRecords, getRecord, modifyRecord, putRecord } from './repo'
import { getOutbox } from './sync'

afterEach(async () => {
  await closeAllDatabases()
  globalThis.indexedDB = new IDBFactory()
})

describe('local database', () => {
  it('gives every account its own database', async () => {
    expect(databaseName('uidA')).not.toBe(databaseName('uidB'))
    const a = await openUserDatabase('uidA')
    const b = await openUserDatabase('uidB')
    await putRecord(a, 'notes', { id: '1', title: 'A only' })
    expect(await getAllRecords(b, 'notes')).toEqual([])
    expect(await getAllRecords(a, 'notes')).toHaveLength(1)
  })

  it('keeps existing notes when upgrading v1 to v2, and queues them for upload', async () => {
    const v1 = await openUserDatabase('uid', 1)
    await putRecord(v1, 'notes', { id: 'keep-me', title: 'Precious' }, { track: false })
    await putRecord(v1, 'folders', { id: 'f1', name: 'Old folder' }, { track: false })
    await closeAllDatabases()
    const v2 = await openUserDatabase('uid', 2)
    expect(await getRecord(v2, 'notes', 'keep-me')).toMatchObject({ title: 'Precious', purged_at: null, synced_rev: 0 })
    expect((await getOutbox(v2)).map((e) => e.key).sort()).toEqual(['folders:f1', 'notes:keep-me'])
  })

  it('upgrades v2 to v3: adds tasks, marks notes as plain notes, and keeps the queue', async () => {
    const v2 = await openUserDatabase('uid', 2)
    await putRecord(v2, 'notes', { id: 'n1', title: 'Before tasks existed', purged_at: null, synced_rev: 0, edit_id: 'e' })
    await closeAllDatabases()
    const v3 = await openUserDatabase('uid', 3)
    expect(await getRecord(v3, 'notes', 'n1')).toMatchObject({ title: 'Before tasks existed', kind: 'note', entry_date: null, mood: null })
    await putRecord(v3, 'tasks', { id: 't1', title: 'First task' })
    expect(await getRecord(v3, 'tasks', 't1')).toBeDefined()
    expect((await getOutbox(v3)).map((e) => e.key).sort()).toEqual(['notes:n1', 'tasks:t1'])
  })

  it('upgrades v4 to v5: adds bookmarks and keeps every existing record', async () => {
    const v4 = await openUserDatabase('uid', 4)
    await putRecord(v4, 'notes', { id: 'n1', title: 'Keep me', kind: 'note', purged_at: null, synced_rev: 0, edit_id: 'e' })
    await putRecord(v4, 'tasks', { id: 't1', title: 'Keep me too' })
    await closeAllDatabases()
    const v5 = await openUserDatabase('uid', 5)
    expect(await getRecord(v5, 'notes', 'n1')).toMatchObject({ title: 'Keep me' })
    expect(await getRecord(v5, 'tasks', 't1')).toMatchObject({ title: 'Keep me too' })
    expect(v5.objectStoreNames.contains('bookmarks')).toBe(true)
    await putRecord(v5, 'bookmarks', { id: 'b1', url: 'https://example.com/' })
    expect((await getOutbox(v5)).map((e) => e.key).sort()).toEqual(['bookmarks:b1', 'notes:n1', 'tasks:t1'])
  })

  it('records a write and its outbox entry together, coalescing repeats', async () => {
    const db = await openUserDatabase('uid')
    await putRecord(db, 'notes', { id: 'n', v: 1 })
    await modifyRecord<{ id: string; v: number }>(db, 'notes', 'n', (c) => ({ id: 'n', v: (c?.v ?? 0) + 1 }))
    await modifyRecord<{ id: string; v: number }>(db, 'notes', 'n', (c) => ({ id: 'n', v: (c?.v ?? 0) + 1 }))
    const outbox = await getOutbox(db)
    expect(outbox).toHaveLength(1)
    expect(outbox[0].key).toBe('notes:n')
  })
})

describe('upgrade to version 6', () => {
  it('adds the file stores and keeps everything that was already there', async () => {
    const v5 = await openUserDatabase('uid-v6', 5)
    await putRecord(v5, 'notes', { id: 'n1', title: 'Keep me' })
    v5.close()
    await closeAllDatabases()
    const v6 = await openUserDatabase('uid-v6', 6)
    expect(v6.objectStoreNames.contains('files')).toBe(true)
    expect(v6.objectStoreNames.contains('file_blobs')).toBe(true)
    expect(await getRecord(v6, 'notes', 'n1')).toMatchObject({ title: 'Keep me' })
  })
})

describe('modifyRecord', () => {
  it('reads and writes atomically and can decline to write', async () => {
    const db = await openUserDatabase('uid')
    await putRecord(db, 'notes', { id: 'n', version: 1 })
    const written = await modifyRecord<{ id: string; version: number }>(db, 'notes', 'n', (c) => ({ id: 'n', version: (c?.version ?? 0) + 1 }))
    expect(written?.version).toBe(2)
    const skipped = await modifyRecord(db, 'notes', 'n', () => null)
    expect(skipped).toBeNull()
    expect((await getRecord<{ version: number }>(db, 'notes', 'n'))?.version).toBe(2)
  })

  it('serialises concurrent changes so no update is lost', async () => {
    const db = await openUserDatabase('uid')
    await putRecord(db, 'notes', { id: 'n', count: 0 })
    await Promise.all(
      Array.from({ length: 20 }, () =>
        modifyRecord<{ id: string; count: number }>(db, 'notes', 'n', (c) => ({ id: 'n', count: (c?.count ?? 0) + 1 })),
      ),
    )
    expect((await getRecord<{ count: number }>(db, 'notes', 'n'))?.count).toBe(20)
  })
})
