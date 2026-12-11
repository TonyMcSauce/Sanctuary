/**
 * Local database (IndexedDB). Notes and folders live here first, and then sync to the cloud.
 *
 * Account isolation: every account gets its own database named by its Firebase UID, so
 * another account on the same browser can never see these records.
 *
 * Signing out keeps the data on this device, so it is still here next time. A deliberate
 * "Remove data from this device" option in Settings deletes it, and only when nothing is
 * waiting to upload.
 */
export { DB_VERSION, closeAllDatabases, databaseName, openUserDatabase } from './db'
export { deleteRecordIf, getAllRecords, getRecord, modifyRecord, putRecord, putRecords } from './repo'
export type { OutboxEntry } from './repo'
export { clearMeta, deleteDatabase, getMeta, getOutbox, setMeta, syncTransaction } from './sync'
export type { StoreName } from './db'
export { requestPersistentStorage, storageStatus } from './storage'
export type { StorageStatus } from './storage'
