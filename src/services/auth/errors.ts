/** Friendly, human error messages for authentication failures. */

const MESSAGES: Record<string, string> = {
  'auth/invalid-email': 'That email address does not look quite right. Please check it and try again.',
  'auth/missing-email': 'Please enter your email address.',
  'auth/missing-password': 'Please enter your password.',
  'auth/user-disabled': 'This account has been disabled. Please get in touch if you think this is a mistake.',
  'auth/user-not-found': 'We could not find an account with those details. Please check them and try again.',
  'auth/wrong-password': 'We could not find an account with those details. Please check them and try again.',
  'auth/invalid-credential': 'We could not find an account with those details. Please check them and try again.',
  'auth/invalid-login-credentials': 'We could not find an account with those details. Please check them and try again.',
  'auth/email-already-in-use': 'An account with this email already exists. Try signing in instead.',
  'auth/weak-password': 'Please choose a stronger password with at least 8 characters.',
  'auth/too-many-requests': 'Too many attempts for now. Please wait a few minutes and try again.',
  'auth/network-request-failed': 'We could not reach the server. Please check your connection and try again.',
  'auth/popup-closed-by-user': 'The Google window was closed before sign in finished. Please try again when you are ready.',
  'auth/cancelled-popup-request': 'The Google window was closed before sign in finished. Please try again when you are ready.',
  'auth/popup-blocked': 'Your browser blocked the Google window. Please allow pop-ups and try again.',
  'auth/account-exists-with-different-credential':
    'An account already exists with this email using a different sign in method. Try your email and password instead.',
  'auth/requires-recent-login': 'For your security, please sign in again to continue.',
  'auth/operation-not-allowed': 'This sign in method is not switched on yet. Please enable it in your Firebase console.',
  'auth/unauthorized-domain': 'This domain is not authorised for sign in yet. Add it to Firebase authorised domains.',
  'auth/api-key-not-valid': 'The Firebase configuration looks incorrect. Please check your environment variables.',
  'auth/invalid-api-key': 'The Firebase configuration looks incorrect. Please check your environment variables.',
  'auth/configuration-not-found': 'Firebase Authentication is not set up for this project yet. Enable it in the Firebase console.',
  'auth/expired-action-code': 'This link has expired. Please request a new one and try again.',
  'auth/invalid-action-code': 'This link is no longer valid. It may have already been used. Please request a new one.',
  'auth/unauthorized-continue-uri': 'This domain is not authorised yet. Add it to Firebase authorised domains.',
  'auth/invalid-continue-uri': 'This domain is not authorised yet. Add it to Firebase authorised domains.',
  'auth/not-configured': 'Sanctuary is not connected to Firebase yet. Add your configuration to continue.',
}

export const FALLBACK_AUTH_MESSAGE = 'We could not finish that just now. Please check your connection and try again in a moment.'

export function friendlyAuthMessage(code: string | undefined): string {
  if (!code) return FALLBACK_AUTH_MESSAGE
  return MESSAGES[code] ?? FALLBACK_AUTH_MESSAGE
}

/** An authentication failure that is always safe to show to the user. */
export class AuthError extends Error {
  readonly code: string

  constructor(code: string, message = friendlyAuthMessage(code)) {
    super(message)
    this.name = 'AuthError'
    this.code = code
  }
}

/** Convert anything thrown by the Firebase SDK into an AuthError. Never leaks raw SDK text. */
export function toAuthError(error: unknown): AuthError {
  if (error instanceof AuthError) return error
  const code =
    typeof error === 'object' && error !== null && 'code' in error && typeof (error as { code: unknown }).code === 'string'
      ? (error as { code: string }).code
      : 'auth/unknown'
  return new AuthError(code)
}
