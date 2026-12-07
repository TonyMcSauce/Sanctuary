/**
 * Cloud database seam. No provider is connected yet: Sanctuary's data lives on the
 * device until the offline engine and Cloudflare D1 arrive in Milestone 3.
 * A D1 adapter will implement DatabaseService here without touching any module.
 */
export { TABLES } from './types'
export type { BaseRecord, DatabaseService, ListOptions, TableName } from './types'
