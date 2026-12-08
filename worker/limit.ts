/**
 * Per caller request cap for /api. Cloudflare keeps the counters, so they are shared across every
 * Worker instance. The caller is the connecting IP address, which also covers people who send bad
 * tokens, since that check happens before sign in is verified. The limiter is optional so local
 * development and tests run without it.
 */
export async function overLimit(limiter: RateLimit | undefined, request: Request): Promise<Response | null> {
  if (!limiter) return null
  const key = request.headers.get('cf-connecting-ip') ?? 'unknown'
  const { success } = await limiter.limit({ key })
  if (success) return null
  return new Response(JSON.stringify({ error: 'rate_limited' }), {
    status: 429,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '60', 'x-content-type-options': 'nosniff' },
  })
}
