import type { StoreName } from './db'
import { done, getAllRecords, wrap, type OutboxEntry } from './repo'

/** Low level storage helpers for the sync engine. No network code lives here. */

export const getOutbox = (db: IDBDatabase) => getAllRecords<OutboxEntry>(db, 'outbox' as StoreName)

export async function getMeta<T>(db: IDBDatabase, key: string): Promise<T | undefined> {
  const row = await wrap<{ key: string; value: T } | undefined>(db.transaction('sync_meta', 'readonly').objectStore('sync_meta').get(key))
  return row?.value
}

export async function setMeta(db: IDBDatabase, key: string, value: unknown): Promise<void> {
  const tx = db.transaction('sync_meta', 'readwrite')
  tx.objectStore('sync_meta').put({ key, value })
  await done(tx)
}

export async function clearMeta(db: IDBDatabase): Promise<void> {
  const tx = db.transaction('sync_meta', 'readwrite')
  tx.objectStore('sync_meta').clear()
  await done(tx)
}

/**
 * Run `change` against the stored record AND its outbox entry in one transaction.
 * `change` returns the record to store (or null to leave it), and whether to clear the
 * queued upload. Used to finish an upload or apply a change that arrived from the server.
 */
export async function syncTransaction<T extends { id: string }>(
  db: IDBDatabase,
  store: StoreName,
  id: string,
  change: (current: T | undefined, entry: OutboxEntry | undefined) => { record?: T; clearOutbox?: boolean; extra?: { store: StoreName; record: { id: string } & Record<string, unknown>; queue?: boolean }[] },
): Promise<void> {
  const stores = ['notes', 'folders', 'tasks', 'bookmarks', 'files', 'file_blobs', 'vault_items', 'vault_conflicts', 'outbox']
  const tx = db.transaction(stores, 'readwrite')
  const objectStore = tx.objectStore(store)
  const outbox = tx.objectStore('outbox')
  const key = `${store}:${id}`
  const recordRequest = objectStore.get(id)
  recordRequest.onsuccess = () => {
    const entryRequest = outbox.get(key)
    entryRequest.onsuccess = () => {
      const result = change(recordRequest.result as T | undefined, entryRequest.result as OutboxEntry | undefined)
      if (result.record) objectStore.put(result.record)
      if (result.clearOutbox) outbox.delete(key)
      for (const extra of result.extra ?? []) {
        tx.objectStore(extra.store).put(extra.record)
        if (extra.queue) outbox.put({ key: `${extra.store}:${extra.record.id}`, store: extra.store, id: extra.record.id, n: Date.now() * 1000 })
      }
    }
  }
  await done(tx)
}

export async function deleteDatabase(name: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
    // `blocked` is only a notice: other tabs are still closing their connections and the delete will finish.
  })
}
