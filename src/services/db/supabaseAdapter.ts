import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { supabaseConfig } from '@/config/env'
import { authService } from '@/services/auth'
import type { BaseRecord, DatabaseService, ListOptions, TableName } from './types'

let client: SupabaseClient | null = null

function getClient(): SupabaseClient | null {
  if (!supabaseConfig) return null
  client ??= createClient(supabaseConfig.url, supabaseConfig.publishableKey, {
    // Every request carries the verified Firebase ID token. Row Level Security
    // reads the Firebase UID from its `sub` claim, never from the frontend.
    accessToken: () => authService.getIdToken(false),
  })
  return client
}

function need(): SupabaseClient {
  const c = getClient()
  if (!c) throw new Error('The cloud database is not configured.')
  return c
}

export const supabaseAdapter: DatabaseService = {
  provider: 'supabase',

  get isConfigured() {
    return supabaseConfig !== null
  },

  async list<T extends BaseRecord>(table: TableName, options: ListOptions = {}) {
    let query = need().from(table).select('*')
    if (options.updatedAfter) query = query.gt('updated_at', options.updatedAfter)
    if (!options.includeDeleted) query = query.is('deleted_at', null)
    if (options.limit) query = query.limit(options.limit)
    const { data, error } = await query
    if (error) throw new Error(error.message)
    return (data ?? []) as T[]
  },

  async upsert(table, rows) {
    if (rows.length === 0) return
    const { error } = await need().from(table).upsert(rows)
    if (error) throw new Error(error.message)
  },

  async softDelete(table, id) {
    const { error } = await need().from(table).update({ deleted_at: new Date().toISOString() }).eq('id', id)
    if (error) throw new Error(error.message)
  },

  async healthCheck() {
    if (!getClient()) return { ok: false, message: 'Not configured. Add your Supabase URL and publishable key.' }
    if (!authService.getCurrentUser()) return { ok: false, message: 'Sign in to test the connection.' }
    const { error } = await need().from('user_preferences').select('owner_id').limit(1)
    if (!error) return { ok: true, message: 'Connected. Row Level Security accepted your sign in token.' }
    if (error.code === '42P01' || /does not exist|schema cache/i.test(error.message))
      return { ok: false, message: 'Reachable, but the database migrations have not been applied yet.' }
    if (/permission denied|jwt/i.test(error.message))
      return { ok: false, message: 'Reachable, but the token was rejected. Check the Firebase integration and the role claim.' }
    return { ok: false, message: 'The database responded with an error. Please check your Supabase setup.' }
  },
}
