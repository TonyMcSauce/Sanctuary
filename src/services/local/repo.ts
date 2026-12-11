import type { StoreName } from './db'

export interface OutboxEntry {
  key: string
  store: StoreName
  id: string
  /** Increases on every local write, so a finished upload can tell whether the record changed meanwhile. */
  n: number
}

let counter = 0
export const nextOutboxNumber = () => Date.now() * 1000 + (counter++ % 1000)

export const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Local write failed.'))
    tx.onabort = () => reject(tx.error ?? new Error('Local write was cancelled.'))
  })

export const wrap = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

export const getAllRecords = <T>(db: IDBDatabase, store: StoreName): Promise<T[]> =>
  wrap<T[]>(db.transaction(store, 'readonly').objectStore(store).getAll())

export const getRecord = <T>(db: IDBDatabase, store: StoreName, id: string): Promise<T | undefined> =>
  wrap<T | undefined>(db.transaction(store, 'readonly').objectStore(store).get(id))

const queue = (tx: IDBTransaction, store: StoreName, id: string) => {
  const entry: OutboxEntry = { key: `${store}:${id}`, store, id, n: nextOutboxNumber() }
  tx.objectStore('outbox').put(entry)
}

/**
 * Every local write goes into the record store AND the outbox inside ONE transaction,
 * so a change can never be saved without also being queued for upload.
 */
export async function putRecord<T extends { id: string }>(db: IDBDatabase, store: StoreName, record: T, options: { track?: boolean } = {}): Promise<void> {
  const track = options.track ?? true
  const tx = db.transaction(track ? [store, 'outbox'] : [store], 'readwrite')
  tx.objectStore(store).put(record)
  if (track) queue(tx, store, record.id)
  await done(tx)
}

/**
 * Several records written together, each into its own store, with the uploads queued in the SAME transaction.
 * Either everything is saved and queued or nothing is. Used when one action touches two stores, such as a new
 * file (its details and its bytes).
 */
export async function putRecords(db: IDBDatabase, writes: { store: StoreName; record: { id: string }; track?: boolean }[]): Promise<void> {
  const stores = [...new Set(writes.map((w) => w.store)), 'outbox']
  const tx = db.transaction(stores, 'readwrite')
  for (const w of writes) {
    tx.objectStore(w.store).put(w.record)
    if (w.track ?? true) queue(tx, w.store, w.record.id)
  }
  await done(tx)
}

/**
 * Atomic read-modify-write. The current stored record is read and the replacement is
 * written inside ONE transaction, so a stale in-memory copy can never overwrite newer
 * data. Return null from `change` to write nothing. Resolves with what was written.
 */
export async function modifyRecord<T extends { id: string }>(
  db: IDBDatabase,
  store: StoreName,
  id: string,
  change: (current: T | undefined) => T | null,
  options: { track?: boolean } = {},
): Promise<T | null> {
  const track = options.track ?? true
  const tx = db.transaction(track ? [store, 'outbox'] : [store], 'readwrite')
  const objectStore = tx.objectStore(store)
  let written: T | null = null
  const getRequest = objectStore.get(id)
  getRequest.onsuccess = () => {
    const next = change(getRequest.result as T | undefined)
    if (next) {
      objectStore.put(next)
      if (track) queue(tx, store, id)
      written = next
    }
  }
  await done(tx)
  return written
}

/** Delete a record (and its queued upload) only if `shouldDelete` approves the stored copy. */
export async function deleteRecordIf<T>(
  db: IDBDatabase,
  store: StoreName,
  id: string,
  shouldDelete: (current: T) => boolean,
): Promise<boolean> {
  const tx = db.transaction([store, 'outbox'], 'readwrite')
  const objectStore = tx.objectStore(store)
  let deleted = false
  const request = objectStore.get(id)
  request.onsuccess = () => {
    if (request.result && shouldDelete(request.result as T)) {
      objectStore.delete(id)
      tx.objectStore('outbox').delete(`${store}:${id}`)
      deleted = true
    }
  }
  await done(tx)
  return deleted
}
