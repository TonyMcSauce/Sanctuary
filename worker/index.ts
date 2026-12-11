import { createVerifier } from './auth'
import { isAuthHelperPath, proxyAuthHelper } from './authProxy'
import { handleApi, type Env } from './handler'
import { overLimit } from './limit'

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)
    if (isAuthHelperPath(url.pathname)) return proxyAuthHelper(request, env.FIREBASE_PROJECT_ID)
    if (url.pathname.startsWith('/api/')) {
      const blocked = await overLimit(env.API_LIMITER, request)
      if (blocked) return blocked
      try {
        return await handleApi(request, env.DB, createVerifier(env.FIREBASE_PROJECT_ID), env.FILES)
      } catch (error) {
        // Name and a short message only: enough to diagnose a failing request, never request content.
        const detail = error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 160) : 'unknown'
        console.error('api_error', request.method, url.pathname, detail)
        return new Response(JSON.stringify({ error: 'server_error', detail }), { status: 500, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
      }
    }
    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>
