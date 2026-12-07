/**
 * Database abstraction. UI and business logic depend on this interface only,
 * so a provider such as Cloudflare D1 can be added, or swapped later, by writing
 * one adapter, without touching any module.
 */

export const TABLES = [
  'users',
  'user_preferences',
  'folders',
  'notes',
  'tags',
  'note_tags',
  'tasks',
  'subtasks',
  'journal_entries',
  'vault_items',
  'vault_metadata',
  'files',
  'sync_metadata',
] as const

export type TableName = (typeof TABLES)[number]

/** Columns every synced record carries. */
export interface BaseRecord {
  id: string
  owner_id: string
  version: number
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export interface ListOptions {
  /** Only rows changed after this ISO timestamp (used by sync). */
  updatedAfter?: string
  includeDeleted?: boolean
  limit?: number
}

export interface DatabaseService {
  readonly provider: string
  readonly isConfigured: boolean
  list<T extends BaseRecord>(table: TableName, options?: ListOptions): Promise<T[]>
  upsert<T extends Partial<BaseRecord>>(table: TableName, rows: T[]): Promise<void>
  /** Soft delete: sets deleted_at so other devices can learn about it. */
  softDelete(table: TableName, id: string): Promise<void>
  /** Lightweight reachability and permissions check for the Settings screen. */
  healthCheck(): Promise<{ ok: boolean; message: string }>
}
