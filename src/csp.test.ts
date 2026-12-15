import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'

describe('Content-Security-Policy', () => {
  it('allows exactly the inline theme script in index.html, so editing it needs a new hash in public/_headers', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
    // Inline scripts are the ones whose opening tag has no attributes. Plain string handling, no HTML regex.
    const inline = html.split('<script>').slice(1).map((part) => part.slice(0, part.indexOf('</script>')))
    expect(inline).toHaveLength(1)
    const hash = `sha256-${createHash('sha256').update(inline[0]).digest('base64')}`
    expect(readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')).toContain(`'${hash}'`)
  })

  it('lets Sanctuary itself use the microphone, which voice notes need, and nobody else', () => {
    const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
    const policy = /Permissions-Policy:\s*(.+)/.exec(headers)?.[1] ?? ''
    expect(policy).toContain('microphone=(self)')
    expect(policy).not.toMatch(/microphone=\*/)
  })

  it('lets a voice note play back, which needs blob audio', () => {
    const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
    const csp = /Content-Security-Policy:\s*(.+)/.exec(headers)?.[1] ?? ''
    expect(csp).toMatch(/media-src[^;]*\bblob:/)
  })
})
