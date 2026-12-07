import { describe, expect, it } from 'vitest'
import { AuthError, FALLBACK_AUTH_MESSAGE, friendlyAuthMessage, toAuthError } from './errors'

describe('friendlyAuthMessage', () => {
  it('maps known Firebase codes to warm, readable messages', () => {
    expect(friendlyAuthMessage('auth/email-already-in-use')).toMatch(/already exists/)
    expect(friendlyAuthMessage('auth/network-request-failed')).toMatch(/connection/)
  })

  it('treats wrong password and unknown user identically so accounts cannot be probed', () => {
    const a = friendlyAuthMessage('auth/wrong-password')
    expect(friendlyAuthMessage('auth/user-not-found')).toBe(a)
    expect(friendlyAuthMessage('auth/invalid-credential')).toBe(a)
  })

  it('explains expired and used email links', () => {
    expect(friendlyAuthMessage('auth/expired-action-code')).toMatch(/expired/)
    expect(friendlyAuthMessage('auth/invalid-action-code')).toMatch(/no longer valid/)
  })

  it('falls back safely for unknown or missing codes', () => {
    expect(friendlyAuthMessage('auth/something-new')).toBe(FALLBACK_AUTH_MESSAGE)
    expect(friendlyAuthMessage(undefined)).toBe(FALLBACK_AUTH_MESSAGE)
  })

  it('never uses dashes as punctuation in user facing copy', () => {
    for (const code of ['auth/invalid-email', 'auth/too-many-requests', 'auth/popup-blocked', 'auth/not-configured']) {
      expect(friendlyAuthMessage(code)).not.toMatch(/[–—]| - /)
    }
  })
})

describe('toAuthError', () => {
  it('converts Firebase style errors without leaking SDK text', () => {
    const err = toAuthError({ code: 'auth/wrong-password', message: 'Firebase: Error (auth/wrong-password).' })
    expect(err).toBeInstanceOf(AuthError)
    expect(err.code).toBe('auth/wrong-password')
    expect(err.message).not.toMatch(/Firebase:/)
  })

  it('handles non error values', () => {
    expect(toAuthError('boom').message).toBe(FALLBACK_AUTH_MESSAGE)
    expect(toAuthError(null).code).toBe('auth/unknown')
  })

  it('passes AuthError through untouched', () => {
    const original = new AuthError('auth/weak-password')
    expect(toAuthError(original)).toBe(original)
  })
})
