import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'

describe('Content-Security-Policy', () => {
  it('allows exactly the inline theme script in index.html, so editing it needs a new hash in public/_headers', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    expect(inline).toHaveLength(1)
    const hash = `sha256-${createHash('sha256').update(inline[0][1]).digest('base64')}`
    expect(readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')).toContain(`'${hash}'`)
  })
})
