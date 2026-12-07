import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app'
import { getAuth, type Auth } from 'firebase/auth'
import { firebaseConfig } from '@/config/env'

/**
 * The only module in Sanctuary that initialises Firebase.
 * Returns null when configuration is missing so the app can explain what to do
 * instead of crashing.
 */
export function getFirebaseAuth(): Auth | null {
  if (!firebaseConfig) return null
  const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig)
  return getAuth(app)
}
