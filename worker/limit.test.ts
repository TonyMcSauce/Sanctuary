import { describe, expect, it } from 'vitest'
import { overLimit } from './limit'

const limiter = (allow: boolean, seen: string[] = []): RateLimit => ({ limit: async ({ key }) => (seen.push(key), { success: allow }) })
const req = (ip?: string) => new Request('https://x.test/api/sync/pull', { headers: ip ? { 'cf-connecting-ip': ip } : {} })

describe('API rate limit', () => {
  it('lets requests through when under the limit, and when no limiter is configured', async () => {
    expect(await overLimit(limiter(true), req('1.2.3.4'))).toBeNull()
    expect(await overLimit(undefined, req('1.2.3.4'))).toBeNull()
  })
  it('answers 429 with a short JSON code and a retry hint when over the limit', async () => {
    const res = await overLimit(limiter(false), req('1.2.3.4'))
    expect(res?.status).toBe(429)
    expect(res?.headers.get('retry-after')).toBe('60')
    expect(await res?.text()).toBe('{"error":"rate_limited"}')
  })
  it('counts each caller by connecting IP address', async () => {
    const seen: string[] = []
    await overLimit(limiter(true, seen), req('9.9.9.9'))
    await overLimit(limiter(true, seen), req())
    expect(seen).toEqual(['9.9.9.9', 'unknown'])
  })
})
