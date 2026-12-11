export const DB_VERSION = 6

export type StoreName = 'notes' | 'folders' | 'tasks' | 'bookmarks' | 'files' | 'file_blobs' | 'vault_items' | 'vault_conflicts'

/** `instance` only exists so tests can run two "devices" for one account. */
export const databaseName = (uid: string, instance = '') => `sanctuary-${uid}${instance ? `~${instance}` : ''}`

/**
 * Upgrade steps run in order, one per version. A step may only ADD things.
 * Never delete or recreate a store here: an upgrade must not be able to erase notes.
 * Milestone 3 adds step 2 (sync queue), for example.
 */
type Migration = (db: IDBDatabase, tx: IDBTransaction) => void

const MIGRATIONS: Record<number, Migration> = {
  1: (db) => {
    const notes = db.createObjectStore('notes', { keyPath: 'id' })
    notes.createIndex('updated_at', 'updated_at')
    notes.createIndex('folder_id', 'folder_id')
    const folders = db.createObjectStore('folders', { keyPath: 'id' })
    folders.createIndex('parent_id', 'parent_id')
  },
}

MIGRATIONS[2] = (db, tx) => {
  // Sync support. Existing records are marked unsynced and queued so notes written
  // before sync existed are uploaded the first time a connection is available.
  db.createObjectStore('outbox', { keyPath: 'key' })
  db.createObjectStore('sync_meta', { keyPath: 'key' })
  const outbox = tx.objectStore('outbox')
  let n = Date.now() * 1000
  for (const store of ['notes', 'folders'] as const) {
    const objectStore = tx.objectStore(store)
    const request = objectStore.openCursor()
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) return
      const record = cursor.value as { id: string; purged_at?: unknown; synced_rev?: unknown; edit_id?: unknown }
      cursor.update(store === 'notes' ? { ...record, purged_at: record.purged_at ?? null, synced_rev: record.synced_rev ?? 0, edit_id: record.edit_id ?? crypto.randomUUID() } : record)
      outbox.put({ key: `${store}:${record.id}`, store, id: record.id, n: n++ })
      cursor.continue()
    }
  }
}

MIGRATIONS[3] = (db, tx) => {
  // Tasks, and journal entries (which are notes with a kind). Existing notes become plain notes.
  db.createObjectStore('tasks', { keyPath: 'id' }).createIndex('due_date', 'due_date')
  const request = tx.objectStore('notes').openCursor()
  request.onsuccess = () => {
    const cursor = request.result
    if (!cursor) return
    const record = cursor.value as { kind?: unknown; entry_date?: unknown; mood?: unknown }
    if (record.kind === undefined) cursor.update({ ...record, kind: 'note', entry_date: record.entry_date ?? null, mood: record.mood ?? null })
    cursor.continue()
  }
}

MIGRATIONS[4] = (db) => {
  // The private vault. Items are stored as ciphertext only. `vault_conflicts` holds a ciphertext copy that
  // lost a sync race while the vault was locked, until the next unlock can turn it into a "Conflicted copy".
  db.createObjectStore('vault_items', { keyPath: 'id' })
  db.createObjectStore('vault_conflicts', { keyPath: 'id' })
}

MIGRATIONS[5] = (db) => {
  // Library bookmarks. A new store only, nothing existing is touched.
  db.createObjectStore('bookmarks', { keyPath: 'id' })
}

MIGRATIONS[6] = (db) => {
  // Library files. `files` holds the details and syncs like a bookmark. `file_blobs` holds the bytes on this device:
  // the copy waiting to upload, or a copy kept after a download. New stores only, nothing existing is touched.
  db.createObjectStore('files', { keyPath: 'id' })
  db.createObjectStore('file_blobs', { keyPath: 'id' })
}

export function runMigrations(db: IDBDatabase, tx: IDBTransaction, oldVersion: number, newVersion: number) {
  for (let v = oldVersion + 1; v <= newVersion; v++) MIGRATIONS[v]?.(db, tx)
}

const open = new Map<string, Promise<IDBDatabase>>()

/** Opens (and if needed migrates) the database for one account. Cached per account. */
export function openUserDatabase(uid: string, version = DB_VERSION, instance = ''): Promise<IDBDatabase> {
  const key = `${databaseName(uid, instance)}@${version}`
  const cached = open.get(key)
  if (cached) return cached
  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName(uid, instance), version)
    request.onupgradeneeded = (event) => {
      runMigrations(request.result, request.transaction!, event.oldVersion, event.newVersion ?? version)
    }
    request.onsuccess = () => {
      const db = request.result
      // If another tab upgrades the schema, let go so it is not blocked.
      db.onversionchange = () => {
        db.close()
        open.delete(key)
      }
      resolve(db)
    }
    request.onerror = () => reject(request.error ?? new Error('Could not open the local database.'))
    request.onblocked = () => reject(new Error('The local database is busy. Close other Sanctuary tabs and try again.'))
  })
  promise.catch(() => open.delete(key))
  open.set(key, promise)
  return promise
}

/** Test helper and sign-out safety: close handles without deleting any data. */
export async function closeAllDatabases(): Promise<void> {
  const dbs = await Promise.all([...open.values()].map((p) => p.catch(() => null)))
  dbs.forEach((db) => db?.close())
  open.clear()
}
