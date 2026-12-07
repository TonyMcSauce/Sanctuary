/**
 * Local database (IndexedDB). Notes and folders live here first, and for now only here.
 *
 * Account isolation: every account gets its own database named by its Firebase UID, so
 * another account on the same browser can never see these records.
 *
 * Signing out keeps the data on this device. Until the sync engine exists (Milestone 3)
 * this is the only copy of a person's notes, so wiping it on sign out would destroy work.
 * A deliberate "remove data from this device" option arrives together with sync.
 */
export { DB_VERSION, closeAllDatabases, databaseName, openUserDatabase } from './db'
export { deleteRecordIf, modifyRecord, getAllRecords, getRecord, putRecord, deleteRecord } from './repo'
export type { StoreName } from './db'
export { requestPersistentStorage, storageStatus } from './storage'
export type { StorageStatus } from './storage'
