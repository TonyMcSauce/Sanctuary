import { createVerifier } from './auth'
import { handleApi, type Env } from './handler'
import { overLimit } from './limit'

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/')) {
      const blocked = await overLimit(env.API_LIMITER, request)
      if (blocked) return blocked
      try {
        return await handleApi(request, env.DB, createVerifier(env.FIREBASE_PROJECT_ID))
      } catch {
        return new Response(JSON.stringify({ error: 'server_error' }), { status: 500, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
      }
    }
    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>
