import { describe, expect, it } from 'vitest'
import { getMissingFirebaseKeys, parseFirebaseConfig, parseSupabaseConfig } from './env'

const full = {
  VITE_FIREBASE_API_KEY: 'k',
  VITE_FIREBASE_AUTH_DOMAIN: 'x.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'x',
  VITE_FIREBASE_APP_ID: '1:2:web:3',
}

describe('parseFirebaseConfig', () => {
  it('returns null and lists missing keys when unconfigured', () => {
    expect(parseFirebaseConfig({})).toBeNull()
    expect(getMissingFirebaseKeys({})).toHaveLength(4)
  })

  it('treats whitespace only values as missing', () => {
    expect(parseFirebaseConfig({ ...full, VITE_FIREBASE_API_KEY: '   ' })).toBeNull()
  })

  it('builds a config when required keys exist, defaulting optional ones', () => {
    const cfg = parseFirebaseConfig(full)
    expect(cfg?.projectId).toBe('x')
    expect(cfg?.storageBucket).toBe('')
  })
})

describe('parseSupabaseConfig', () => {
  it('requires both url and key', () => {
    expect(parseSupabaseConfig({ VITE_SUPABASE_URL: 'https://a.supabase.co' })).toBeNull()
    expect(parseSupabaseConfig({ VITE_SUPABASE_URL: 'https://a.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'p' })).toEqual({
      url: 'https://a.supabase.co',
      publishableKey: 'p',
    })
  })
})
