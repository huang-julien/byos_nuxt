import { H3, readBody } from 'nitro/h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as session from '../node_modules/nuxt-auth-utils/dist/runtime/server/utils/session.js'
import login from '../server/api/login.post'
import guard from '../server/middleware/auth'

const SITE = 'http://byos.local:3000'
const JSON_TYPE = { 'content-type': 'application/json' }

const config = vi.hoisted(() => ({
  appSecret: 'a-secret-that-is-only-used-by-tests',
  adminPassword: '',
  trustedProxy: false,
  session: { name: 'nuxt-auth-session', maxAge: 60, cookie: { sameSite: 'lax' } },
  trmnl: { imagePath: '/trmnl/image' },
}))
vi.mock('nuxt/internal/server-runtime-config', () => ({ useRuntimeConfig: () => config }))

// the guard and the login route as they are, in front of a route that says it was reached
const app = new H3()
app.use(guard as never)
app.post('/api/login', login as never)
app.all('/**', async event => ({ reached: true, body: await readBody(event) }))

function send(path: string, { ip = '192.168.1.5', ...init }: RequestInit & { ip?: string } = {}) {
  const request = new Request(SITE + path, { ...init, duplex: 'half' } as RequestInit)
  return app.fetch(Object.assign(request, { ip }))
}
const isReached = async (response: Response) => response.ok && (await response.text()).includes('reached')

async function logIn(headers = {}) {
  const response = await send('/api/login', { method: 'POST', headers: { ...JSON_TYPE, ...headers }, body: JSON.stringify({ password: config.adminPassword }) })
  expect(response.status).toBe(200)
  const cookies = response.headers.getSetCookie()
  expect(cookies).toHaveLength(1)
  return { cookie: cookies[0]!.split(';')[0]!, attributes: cookies[0]! }
}

beforeEach(() => {
  config.adminPassword = 'correct horse'
  vi.stubGlobal('getUserSession', session.getUserSession)
  vi.stubGlobal('setUserSession', session.setUserSession)
  vi.stubGlobal('clearUserSession', session.clearUserSession)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('access', () => {
  it('stops a visitor, without giving them a cookie', async () => {
    const page = await send('/')
    expect([page.status, page.headers.get('location')]).toEqual([302, '/login'])
    const api = await send('/api/admin/state')
    expect(api.status).toBe(401)
    expect((await send('/api/_auth/session')).status).toBe(401)
    expect(await isReached(await send('/login'))).toBe(true)
    expect([page, api].flatMap(response => response.headers.getSetCookie())).toEqual([])
  })

  it('lets a browser that logged in through', async () => {
    const { cookie } = await logIn()
    expect(await isReached(await send('/api/admin/state', { headers: { cookie } }))).toBe(true)
    expect((await send('/login', { headers: { cookie } })).headers.get('location')).toBe('/')
  })

  it('refuses a session of an earlier password', async () => {
    const { cookie } = await logIn()
    config.adminPassword = 'another password'
    expect((await send('/api/admin/state', { headers: { cookie } })).status).toBe(401)
  })

  it('expires a cookie it cannot read', async () => {
    const response = await send('/', { headers: { cookie: 'nuxt-auth-session=made-up' } })
    expect(response.status).toBe(302)
    expect(response.headers.getSetCookie()).toEqual([expect.stringMatching(/^nuxt-auth-session=; Max-Age=0/)])
  })

  it('logs out on plain HTTP and on HTTPS, with any session', async () => {
    const { cookie, attributes } = await logIn()
    expect(attributes).not.toContain('Secure')
    config.adminPassword = 'another password'
    const http = await send('/api/_auth/session', { method: 'DELETE', headers: { cookie } })
    expect(http.status).toBe(200)
    expect(http.headers.getSetCookie()).toEqual([expect.stringMatching(/^nuxt-auth-session=; Max-Age=0/)])
    expect(http.headers.getSetCookie()[0]).not.toContain('Secure')

    const https = { 'x-forwarded-proto': 'https' }
    expect((await logIn(https)).attributes).toContain('Secure')
    const out = await send('/api/_auth/session', { method: 'DELETE', headers: { cookie, ...https } })
    expect(out.headers.getSetCookie()[0]).toContain('Secure')
  })

  it('opens the devices only while there is no password', async () => {
    config.adminPassword = ''
    for (const path of ['/', '/login', '/api/login', '/api/admin/state', '/api/_auth/session']) {
      expect((await send(path)).status, path).toBe(503)
    }
    for (const path of ['/api/setup', '/api/display', '/trmnl/image/a.png']) {
      expect(await isReached(await send(path)), path).toBe(true)
    }
  })
})

describe('a password that is too short', () => {
  it('keeps the dashboard closed, and says so once in the log', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    config.adminPassword = 'eleven char'
    for (const path of ['/', '/login', '/api/login', '/api/admin/state']) {
      const response = await send(path)
      expect(response.status, path).toBe(503)
      expect(await response.text()).toContain('at least 12 characters')
    }
    expect(warn.mock.calls.flat().filter(line => line.includes('12 characters'))).toHaveLength(1)
    expect(await isReached(await send('/api/display'))).toBe(true)
    // Nuxt reads an env value made of digits as a number
    config.adminPassword = 123456789012 as never
    expect(await isReached(await send('/login'))).toBe(true)
    warn.mockRestore()
  })
})

describe('writes', () => {
  const pair = (headers: Record<string, string>, body = '{"open":true}') => send('/api/admin/pairing', { method: 'POST', headers, body })

  it('refuses another site', async () => {
    const { cookie } = await logIn()
    const json = { cookie, ...JSON_TYPE }
    for (const headers of [{ origin: 'http://byos.local:8080' }, { origin: 'null' }, { 'sec-fetch-site': 'same-site' }]) {
      expect((await pair({ ...json, ...headers })).status, JSON.stringify(headers)).toBe(403)
    }
    expect((await send('/api/_auth/session', { method: 'DELETE', headers: { cookie, origin: 'http://other.example' } })).status).toBe(403)
    expect((await send('/api/login', { method: 'POST', headers: { ...JSON_TYPE, origin: 'http://other.example' }, body: '{}' })).status).toBe(403)
  })

  it('accepts the dashboard, a proxy in front of it, and curl', async () => {
    const { cookie } = await logIn()
    const json = { cookie, ...JSON_TYPE }
    for (const headers of [{ origin: SITE }, { 'origin': 'https://byos.example', 'x-forwarded-host': 'byos.example' }, {}]) {
      expect(await isReached(await pair({ ...json, ...headers })), JSON.stringify(headers)).toBe(true)
    }
  })

  it('takes JSON only from the dashboard, and anything from a device', async () => {
    const { cookie } = await logIn()
    const form = { 'content-type': 'text/plain', 'content-length': '13' }
    expect((await pair({ cookie, ...form })).status).toBe(415)
    expect(await isReached(await send('/api/log', { method: 'POST', headers: { ...form, origin: 'http://other.example' }, body: '{"open":true}' }))).toBe(true)
  })
})

describe('bodies', () => {
  const big = JSON.stringify({ password: 'a'.repeat(70_000) })
  const chunked = () => new Blob([big]).stream()

  it('refuses a big one before it is read, and while it is read when its size is not announced', async () => {
    for (const path of ['/api/login', '/api/log']) {
      const headers = { ...JSON_TYPE, 'content-length': String(big.length) }
      expect((await send(path, { method: 'POST', headers, body: big })).status, path).toBe(413)
      expect((await send(path, { method: 'POST', headers: JSON_TYPE, body: chunked() })).status, path).toBe(413)
    }
  })

  it('lets a browser that logged in save a config of up to 1 MB', async () => {
    const { cookie } = await logIn()
    const save = (size: number, headers = {}, path = '/api/admin/config', method = 'PUT') =>
      send(path, { method, headers: { ...JSON_TYPE, ...headers }, body: new Blob([JSON.stringify('a'.repeat(size))]).stream() })
    expect(await isReached(await save(1_000_000, { cookie }))).toBe(true)
    expect((await save(1_100_000, { cookie })).status).toBe(413)
    expect((await save(70_000)).status).toBe(401)
    expect((await save(70_000, { cookie }, '/api/admin/pairing', 'POST')).status).toBe(413)
    expect((await save(70_000, { cookie }, '/api/admin/config', 'POST')).status).toBe(413)
  })
})

describe('dev tools', () => {
  it('are open to this machine only', async () => {
    for (const path of ['/__trmnl__/clock.png', '/_storybook/']) {
      expect((await send(path, { ip: '127.0.0.1' })).status, path).toBe(302)
      vi.stubGlobal('isDev', true)
      for (const ip of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) expect(await isReached(await send(path, { ip })), ip).toBe(true)
      expect((await send(path)).status, path).toBe(302)
      vi.stubGlobal('isDev', false)
    }
  })
})
