import { supabaseAdapter } from './supabaseAdapter'
import type { DatabaseService } from './types'

/**
 * Single choke point for choosing the cloud database provider.
 * Add a Cloudflare D1 adapter here later without changing any caller.
 */
export const db: DatabaseService = supabaseAdapter

export { TABLES } from './types'
export type { BaseRecord, DatabaseService, ListOptions, TableName } from './types'
