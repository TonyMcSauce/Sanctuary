/**
 * Serves Firebase's sign in helper (/__/auth/*) from Sanctuary's own address.
 *
 * Why: Google sign in by redirect keeps a little state in the browser between leaving and coming back. When the
 * helper lives on another site (the project's firebaseapp.com address), Safari on iPhone and iPad treats that state
 * as third party and throws it away, so sign in from an installed web app never finishes. Served from the same
 * address as the app, the state is first party and survives. This is Firebase's own recommended fix.
 *
 * Only the helper's own paths are forwarded, only to the one project's helper host, only for reads, and no cookies
 * travel in either direction.
 */

export const AUTH_HELPER_PREFIX = '/__/auth/'

/** Project ids are lowercase letters, digits and hyphens. Anything else would not name a Firebase host. */
const PROJECT_ID = /^[a-z0-9][a-z0-9-]{4,60}$/

export const isAuthHelperPath = (pathname: string) => pathname.startsWith(AUTH_HELPER_PREFIX)

export async function proxyAuthHelper(request: Request, projectId: string | undefined, fetcher: typeof fetch = fetch): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } })
  if (!projectId || !PROJECT_ID.test(projectId)) return new Response('Sign in helper is not set up', { status: 503 })

  const url = new URL(request.url)
  // new URL() already resolves "..", but refuse anything that still tries to climb out of the helper's folder.
  if (!isAuthHelperPath(url.pathname) || url.pathname.includes('..')) return new Response('Not found', { status: 404 })

  const upstream = new URL(`https://${projectId}.firebaseapp.com${url.pathname}${url.search}`)
  const sent = new Headers()
  for (const name of ['accept', 'accept-language', 'user-agent']) {
    const value = request.headers.get(name)
    if (value) sent.set(name, value)
  }
  const reply = await fetcher(upstream, { method: request.method, headers: sent, redirect: 'manual' })

  // Never hand a cookie from another site to this one, and never follow a redirect off the helper's host.
  const headers = new Headers(reply.headers)
  headers.delete('set-cookie')
  if (reply.status >= 300 && reply.status < 400) {
    const to = headers.get('location')
    if (to) {
      const next = new URL(to, upstream)
      if (next.host !== upstream.host) return new Response('Bad gateway', { status: 502 })
      headers.set('location', `${next.pathname}${next.search}`)
    }
  }
  return new Response(request.method === 'HEAD' ? null : reply.body, { status: reply.status, headers })
}
