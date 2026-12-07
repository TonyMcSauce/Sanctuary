import type { StoreName } from './db'

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Local write failed.'))
    tx.onabort = () => reject(tx.error ?? new Error('Local write was cancelled.'))
  })

const wrap = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

export const getAllRecords = <T>(db: IDBDatabase, store: StoreName): Promise<T[]> =>
  wrap<T[]>(db.transaction(store, 'readonly').objectStore(store).getAll())

export const getRecord = <T>(db: IDBDatabase, store: StoreName, id: string): Promise<T | undefined> =>
  wrap<T | undefined>(db.transaction(store, 'readonly').objectStore(store).get(id))

export async function putRecord<T>(db: IDBDatabase, store: StoreName, record: T): Promise<void> {
  const tx = db.transaction(store, 'readwrite')
  tx.objectStore(store).put(record)
  await done(tx)
}

export async function deleteRecord(db: IDBDatabase, store: StoreName, id: string): Promise<void> {
  const tx = db.transaction(store, 'readwrite')
  tx.objectStore(store).delete(id)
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
): Promise<T | null> {
  const tx = db.transaction(store, 'readwrite')
  const objectStore = tx.objectStore(store)
  let written: T | null = null
  const getRequest = objectStore.get(id)
  getRequest.onsuccess = () => {
    const next = change(getRequest.result as T | undefined)
    if (next) {
      objectStore.put(next)
      written = next
    }
  }
  await done(tx)
  return written
}

/** Delete a record only if `shouldDelete` approves the stored copy, in one transaction. */
export async function deleteRecordIf<T>(
  db: IDBDatabase,
  store: StoreName,
  id: string,
  shouldDelete: (current: T) => boolean,
): Promise<boolean> {
  const tx = db.transaction(store, 'readwrite')
  const objectStore = tx.objectStore(store)
  let deleted = false
  const request = objectStore.get(id)
  request.onsuccess = () => {
    if (request.result && shouldDelete(request.result as T)) {
      objectStore.delete(id)
      deleted = true
    }
  }
  await done(tx)
  return deleted
}
