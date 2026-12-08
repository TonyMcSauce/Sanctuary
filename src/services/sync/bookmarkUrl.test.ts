import { describe, expect, it } from 'vitest'
import { hostOf, isSafeBookmarkUrl, normalizeBookmarkUrl } from './bookmarkUrl'

describe('bookmark addresses', () => {
  it('adds https to a bare address and keeps the path', () => {
    expect(normalizeBookmarkUrl('example.com/a/b?x=1')).toBe('https://example.com/a/b?x=1')
    expect(normalizeBookmarkUrl('  https://example.com  ')).toBe('https://example.com/')
    expect(normalizeBookmarkUrl('http://example.com/x')).toBe('http://example.com/x')
  })

  it('refuses phrases with spaces and bare words instead of repairing them', () => {
    for (const bad of ['not a link', 'https://example.com/a b', 'hello', 'a b.com']) expect(normalizeBookmarkUrl(bad)).toBeNull()
    expect(isSafeBookmarkUrl('https://example.com/a b')).toBe(false)
    expect(normalizeBookmarkUrl('localhost')).toBe('https://localhost/')
    expect(normalizeBookmarkUrl('127.0.0.1:8080/x')).toBe('https://127.0.0.1:8080/x')
  })

  it('treats a host with a port as an address, not a scheme', () => {
    expect(normalizeBookmarkUrl('localhost:3000/app')).toBe('https://localhost:3000/app')
  })

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'blob:https://example.com/abc',
    'ftp://example.com/file',
    'vbscript:msgbox(1)',
    '',
    '   ',
    'https://',
    'https://user:pass@example.com/',
  ])('refuses %j', (bad) => {
    expect(normalizeBookmarkUrl(bad)).toBeNull()
  })

  it('checks stored addresses strictly', () => {
    expect(isSafeBookmarkUrl('https://example.com/ok')).toBe(true)
    expect(isSafeBookmarkUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeBookmarkUrl('https://example.com/\u0000')).toBe(false)
    expect(isSafeBookmarkUrl(`https://example.com/${'a'.repeat(2100)}`)).toBe(false)
    expect(isSafeBookmarkUrl(42)).toBe(false)
  })

  it('shows the host without www', () => {
    expect(hostOf('https://www.example.com/page')).toBe('example.com')
    expect(hostOf('https://blog.example.com/')).toBe('blog.example.com')
  })
})
