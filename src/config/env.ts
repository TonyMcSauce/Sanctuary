/**
 * Central place where environment configuration is read and validated.
 * Nothing else in the app touches import.meta.env directly.
 */

export interface FirebaseConfig {
  apiKey: string
  authDomain: string
  projectId: string
  storageBucket: string
  messagingSenderId: string
  appId: string
}

export interface SupabaseConfig {
  url: string
  publishableKey: string
}

type EnvLike = Record<string, unknown>

const read = (env: EnvLike, key: string): string => {
  const value = env[key]
  return typeof value === 'string' ? value.trim() : ''
}

/** Keys Sanctuary cannot start authentication without. */
export const REQUIRED_FIREBASE_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
] as const

export function getMissingFirebaseKeys(env: EnvLike): string[] {
  return REQUIRED_FIREBASE_KEYS.filter((key) => !read(env, key))
}

export function parseFirebaseConfig(env: EnvLike): FirebaseConfig | null {
  if (getMissingFirebaseKeys(env).length > 0) return null
  return {
    apiKey: read(env, 'VITE_FIREBASE_API_KEY'),
    authDomain: read(env, 'VITE_FIREBASE_AUTH_DOMAIN'),
    projectId: read(env, 'VITE_FIREBASE_PROJECT_ID'),
    storageBucket: read(env, 'VITE_FIREBASE_STORAGE_BUCKET'),
    messagingSenderId: read(env, 'VITE_FIREBASE_MESSAGING_SENDER_ID'),
    appId: read(env, 'VITE_FIREBASE_APP_ID'),
  }
}

export function parseSupabaseConfig(env: EnvLike): SupabaseConfig | null {
  const url = read(env, 'VITE_SUPABASE_URL')
  const publishableKey = read(env, 'VITE_SUPABASE_PUBLISHABLE_KEY')
  if (!url || !publishableKey) return null
  return { url, publishableKey }
}

const env = import.meta.env as EnvLike

export const firebaseConfig = parseFirebaseConfig(env)
export const missingFirebaseKeys = getMissingFirebaseKeys(env)
export const supabaseConfig = parseSupabaseConfig(env)
