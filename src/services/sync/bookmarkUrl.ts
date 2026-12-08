/**
 * The one set of rules for what counts as a bookmarkable address. The app uses it to tidy what a person
 * pastes, and the Worker uses it again so a hand made request cannot store anything else.
 */

export const MAX_BOOKMARK_URL = 2048

/** Anything that is not a plain web address is refused: javascript:, data:, file:, blob: and so on. */
export function isSafeBookmarkUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_BOOKMARK_URL) return false
  // Control characters and spaces never belong in a stored address.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000- \u007f]/.test(value)) return false
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    return false
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
  // An address with a name and password in front of the host is a classic way to disguise where a link goes.
  if (parsed.username !== '' || parsed.password !== '') return false
  return parsed.hostname !== ''
}

/**
 * Turns what a person typed or pasted into a clean address, or null if it cannot be one.
 * "example.com/a" becomes "https://example.com/a". Anything with another scheme is refused, not repaired.
 */
export function normalizeBookmarkUrl(raw: string): string | null {
  const text = raw.trim()
  if (!text) return null
  // A pasted address never has spaces in it. A phrase with spaces is a mistake, not a link to repair.
  if (/\s/.test(text)) return null
  // A scheme is anything like "word:" at the start, except a host and port such as "localhost:3000".
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/?#]*:\d+(\/|$|\?|#)/.test(text)
  const candidate = hasScheme ? text : `https://${text}`
  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    return null
  }
  // Drop the fragment only when it is empty, keep everything else exactly as written.
  // A bare word such as "hello" has no dot, so it is almost certainly a typo. Only "localhost" and numeric hosts are allowed without one.
  const host = parsed.hostname
  const plausible = host.includes('.') || host === 'localhost' || host.startsWith('[')
  const href = parsed.href
  return plausible && isSafeBookmarkUrl(href) ? href : null
}

/** The host to show next to a bookmark, without a leading "www.". */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
