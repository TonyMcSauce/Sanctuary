/** Provider-neutral shapes. The rest of the app never sees Firebase types. */

export interface SanctuaryUser {
  /** Firebase UID: the canonical owner identifier for every record. */
  uid: string
  email: string | null
  displayName: string | null
  photoURL: string | null
  emailVerified: boolean
  providerIds: string[]
}

export type Unsubscribe = () => void

export interface AuthService {
  readonly isConfigured: boolean
  signUp(email: string, password: string, displayName?: string): Promise<SanctuaryUser>
  signIn(email: string, password: string): Promise<SanctuaryUser>
  signInWithGoogle(): Promise<void>
  /** After coming back from Google by redirect: rejects with a friendly error if sign in did not finish. Does nothing otherwise. */
  finishRedirect(): Promise<void>
  signOut(): Promise<void>
  resetPassword(email: string): Promise<void>
  sendVerificationEmail(): Promise<void>
  /** Checks a password reset link from an email and returns the account email it belongs to. */
  verifyPasswordResetCode(code: string): Promise<string>
  confirmPasswordReset(code: string, newPassword: string): Promise<void>
  /** Completes an email verification link. */
  applyActionCode(code: string): Promise<void>
  updateDisplayName(name: string): Promise<SanctuaryUser>
  /** Re-reads the account from the server, for example after email verification. */
  reloadUser(): Promise<SanctuaryUser | null>
  getCurrentUser(): SanctuaryUser | null
  /** Firebase ID token, used by the database layer as the bearer credential. */
  getIdToken(forceRefresh?: boolean): Promise<string | null>
  onAuthStateChanged(listener: (user: SanctuaryUser | null) => void): Unsubscribe
}
