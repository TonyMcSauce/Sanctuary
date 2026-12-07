import {
  GoogleAuthProvider,
  applyActionCode as firebaseApplyActionCode,
  confirmPasswordReset as firebaseConfirmPasswordReset,
  createUserWithEmailAndPassword,
  onAuthStateChanged as firebaseOnAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  updateProfile,
  verifyPasswordResetCode as firebaseVerifyPasswordResetCode,
  type ActionCodeSettings,
  type Auth,
  type User,
} from 'firebase/auth'
import { AuthError, toAuthError } from './errors'
import { getFirebaseAuth } from './firebase'
import type { AuthService, SanctuaryUser, Unsubscribe } from './types'

function toUser(user: User): SanctuaryUser {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
    emailVerified: user.emailVerified,
    providerIds: user.providerData.map((p) => p.providerId),
  }
}

/**
 * Email links open Sanctuary's own /auth/action page once the template action URL is
 * configured in the Firebase console (see README), never a generic Firebase screen.
 */
const continueUrl = (path: string): ActionCodeSettings => ({ url: `${window.location.origin}${path}` })

function requireAuth(): Auth {
  const auth = getFirebaseAuth()
  if (!auth) throw new AuthError('auth/not-configured')
  return auth
}

/** Wrap a Firebase call so callers only ever see friendly AuthErrors. */
async function guarded<T>(run: (auth: Auth) => Promise<T>): Promise<T> {
  try {
    return await run(requireAuth())
  } catch (error) {
    throw toAuthError(error)
  }
}

export const authService: AuthService = {
  get isConfigured() {
    return getFirebaseAuth() !== null
  },

  signUp: (email, password, displayName) =>
    guarded(async (auth) => {
      const credential = await createUserWithEmailAndPassword(auth, email.trim(), password)
      if (displayName?.trim()) await updateProfile(credential.user, { displayName: displayName.trim() })
      // Fire and forget: a failed email must not undo a successful registration.
      sendEmailVerification(credential.user, continueUrl('/')).catch(() => undefined)
      // Supabase needs the `role` claim, which can land a moment after sign up.
      await credential.user.getIdToken(true).catch(() => undefined)
      return toUser(credential.user)
    }),

  signIn: (email, password) =>
    guarded(async (auth) => toUser((await signInWithEmailAndPassword(auth, email.trim(), password)).user)),

  signInWithGoogle: () =>
    guarded(async (auth) => {
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' })
      try {
        await signInWithPopup(auth, provider)
      } catch (error) {
        const code = (error as { code?: string }).code
        // Installed iOS web apps often cannot open popups, so fall back to a redirect.
        if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
          await signInWithRedirect(auth, provider)
          return
        }
        throw error
      }
    }),

  signOut: () => guarded((auth) => firebaseSignOut(auth)),

  resetPassword: (email) => guarded((auth) => sendPasswordResetEmail(auth, email.trim(), continueUrl('/login'))),

  sendVerificationEmail: () =>
    guarded(async (auth) => {
      if (!auth.currentUser) throw new AuthError('auth/user-not-found')
      await sendEmailVerification(auth.currentUser, continueUrl('/'))
    }),

  verifyPasswordResetCode: (code) => guarded((auth) => firebaseVerifyPasswordResetCode(auth, code)),

  confirmPasswordReset: (code, newPassword) => guarded((auth) => firebaseConfirmPasswordReset(auth, code, newPassword)),

  applyActionCode: (code) => guarded((auth) => firebaseApplyActionCode(auth, code)),

  updateDisplayName: (name) =>
    guarded(async (auth) => {
      if (!auth.currentUser) throw new AuthError('auth/user-not-found')
      await updateProfile(auth.currentUser, { displayName: name.trim() })
      return toUser(auth.currentUser)
    }),

  reloadUser: () =>
    guarded(async (auth) => {
      if (!auth.currentUser) return null
      await auth.currentUser.reload()
      await auth.currentUser.getIdToken(true)
      return toUser(auth.currentUser)
    }),

  getCurrentUser: () => {
    const user = getFirebaseAuth()?.currentUser
    return user ? toUser(user) : null
  },

  getIdToken: async (forceRefresh = false) => {
    const user = getFirebaseAuth()?.currentUser
    return user ? user.getIdToken(forceRefresh) : null
  },

  onAuthStateChanged: (listener): Unsubscribe => {
    const auth = getFirebaseAuth()
    if (!auth) {
      listener(null)
      return () => undefined
    }
    return firebaseOnAuthStateChanged(auth, (user) => listener(user ? toUser(user) : null))
  },
}
