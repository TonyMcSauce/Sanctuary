import { describe, expect, it } from 'vitest'
import { isAuthHelperPath, proxyAuthHelper } from './authProxy'

const ask = (path: string, init: RequestInit = {}) => new Request(`https://app.test${path}`, init)
const fakeFetch = (reply: Response, seen: { url?: string; headers?: Headers } = {}) =>
  (async (input: RequestInfo | URL, init?: RequestInit) => {
    seen.url = String(input)
    seen.headers = new Headers(init?.headers)
    return reply
  }) as typeof fetch

describe('Firebase sign in helper proxy', () => {
  it('recognises only the helper paths', () => {
    expect(isAuthHelperPath('/__/auth/handler')).toBe(true)
    expect(isAuthHelperPath('/__/auth')).toBe(false)
    expect(isAuthHelperPath('/api/sync')).toBe(false)
  })

  it('forwards a read to the project helper, keeping the query, and passes the body back', async () => {
    const seen: { url?: string; headers?: Headers } = {}
    const res = await proxyAuthHelper(
      ask('/__/auth/handler?apiKey=k&mode=signIn', { headers: { cookie: 'secret=1', authorization: 'Bearer nope', accept: 'text/html' } }),
      'demo-project-1',
      fakeFetch(new Response('<html>ok</html>', { headers: { 'content-type': 'text/html', 'set-cookie': 'a=b' } }), seen),
    )
    expect(seen.url).toBe('https://demo-project-1.firebaseapp.com/__/auth/handler?apiKey=k&mode=signIn')
    expect(seen.headers?.get('cookie')).toBeNull()
    expect(seen.headers?.get('authorization')).toBeNull()
    expect(seen.headers?.get('accept')).toBe('text/html')
    expect(res.status).toBe(200)
    expect(res.headers.get('set-cookie')).toBeNull()
    expect(await res.text()).toBe('<html>ok</html>')
  })

  it('refuses anything but reads', async () => {
    const res = await proxyAuthHelper(ask('/__/auth/handler', { method: 'POST', body: 'x' }), 'demo-project-1', fakeFetch(new Response('no')))
    expect(res.status).toBe(405)
  })

  it('says plainly when no project is configured, or the id is not a project id', async () => {
    expect((await proxyAuthHelper(ask('/__/auth/handler'), undefined, fakeFetch(new Response('x')))).status).toBe(503)
    expect((await proxyAuthHelper(ask('/__/auth/handler'), 'evil.example.com/', fakeFetch(new Response('x')))).status).toBe(503)
  })

  it('does not follow a redirect to another site', async () => {
    const res = await proxyAuthHelper(ask('/__/auth/handler'), 'demo-project-1', fakeFetch(new Response(null, { status: 302, headers: { location: 'https://evil.test/steal' } })))
    expect(res.status).toBe(502)
  })

  it('keeps a redirect inside the helper as a local path', async () => {
    const res = await proxyAuthHelper(ask('/__/auth/handler'), 'demo-project-1', fakeFetch(new Response(null, { status: 302, headers: { location: '/__/auth/iframe?x=1' } })))
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/__/auth/iframe?x=1')
  })
})
