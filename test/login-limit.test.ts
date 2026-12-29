import { beforeEach, describe, expect, it, vi } from 'vitest'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

const config = vi.hoisted(() => ({ trustedProxy: false }))
vi.mock('nuxt/internal/server-runtime-config', () => ({ useRuntimeConfig: () => config }))

const right = true
const wrong = false
let limit: typeof import('../server/utils/auth/login-limit')

beforeEach(async () => {
  config.trustedProxy = false
  vi.spyOn(console, 'warn').mockClear().mockImplementation(() => {})
  // the counters are in the module
  vi.resetModules()
  limit = await import('../server/utils/auth/login-limit')
})

describe('tryLogin', () => {
  it('makes an address wait after five failures, twice as long each time', () => {
    for (let i = 0; i < 4; i++) expect(limit.tryLogin('10.0.0.1', wrong, 0).wait).toBe(0)
    expect(limit.tryLogin('10.0.0.1', wrong, 0).wait).toBe(MINUTE)
    // the right password too, and no other address
    expect(limit.tryLogin('10.0.0.1', right, 1000)).toEqual({ ok: false, wait: MINUTE - 1000, delay: 0 })
    expect(limit.tryLogin('10.0.0.2', right, 1000).ok).toBe(true)
    expect(limit.tryLogin('10.0.0.1', wrong, MINUTE).wait).toBe(2 * MINUTE)
    expect(limit.tryLogin('10.0.0.1', right, 3 * MINUTE).ok).toBe(true)
    expect(limit.tryLogin('10.0.0.1', wrong, 3 * MINUTE).wait).toBe(0)
  })

  it('counts an IPv6 network as one address', () => {
    for (let i = 1; i <= 5; i++) limit.tryLogin(`2001:db8::${i}`, wrong, 0)
    expect(limit.tryLogin('2001:db8:0:0:ffff::1', right, 0).ok).toBe(false)
    expect(limit.tryLogin('2001:db8:0:1::1', right, 0).ok).toBe(true)
  })

  it('answers one login every five seconds after a hundred failures', () => {
    failEverywhere()
    expect(limit.tryLogin('10.0.0.1', right, 0)).toEqual({ ok: true, wait: 0, delay: 5000 })
    for (let i = 2; i <= 6; i++) expect(limit.tryLogin(`10.0.0.${i}`, wrong, 0)).toEqual({ ok: false, wait: 0, delay: i * 5000 })
    // the queue is full: the right password is refused like a wrong one, which is not counted
    for (const password of [right, wrong]) {
      expect(limit.tryLogin('10.0.0.7', password, 0)).toEqual({ ok: false, wait: 5000, delay: 0 })
      expect(limit.tryLogin('10.0.0.7', password, 4000)).toEqual({ ok: false, wait: 1000, delay: 0 })
    }
    expect(limit.tryLogin('10.0.0.7', right, 5000)).toEqual({ ok: true, wait: 0, delay: 30_000 })
    expect(limit.tryLogin('10.0.0.8', right, HOUR + 1).delay).toBe(0)
  })

  it('does not slow down an address the right password came from, and still limits it', () => {
    limit.tryLogin('10.0.0.1', right, 0)
    failEverywhere()
    for (let i = 0; i < 20; i++) limit.tryLogin(`10.0.2.${i}`, wrong, 0)
    expect(limit.tryLogin('10.0.0.1', right, 0)).toEqual({ ok: true, wait: 0, delay: 0 })
    for (let i = 0; i < 5; i++) limit.tryLogin('10.0.0.1', wrong, 0)
    expect(limit.tryLogin('10.0.0.1', right, 0)).toEqual({ ok: false, wait: MINUTE, delay: 0 })
  })

  it('logs a lock once, not each login it refuses', () => {
    for (let i = 0; i < 20; i++) limit.tryLogin('10.0.0.1', wrong, 0)
    expect(console.warn).toHaveBeenCalledTimes(1)
  })

  it('forgets the address whose last failure is the oldest, past ten thousand', () => {
    limit.tryLogin('10.0.0.1', right, 0)
    limit.tryLogin('10.0.0.2', right, 0)
    for (const ip of ['10.0.0.1', '10.0.0.2']) for (let i = 0; i < 4; i++) limit.tryLogin(ip, wrong, 0)
    // each at a time of its own, so that none waits in the queue
    for (let i = 0; i < 9_998; i++) limit.tryLogin(`10.1.${i >> 8}.${i & 255}`, wrong, i * 5000)
    const now = 9_998 * 5000
    // the fifth failure of the first one, which makes it the latest: the next address takes the place of the second
    expect(limit.tryLogin('10.0.0.1', wrong, now).wait).toBe(MINUTE)
    limit.tryLogin('10.2.0.1', wrong, now)
    expect(limit.tryLogin('10.0.0.1', wrong, now).wait).toBe(MINUTE)
    expect(limit.tryLogin('10.0.0.2', wrong, now).wait).toBe(0)
  })
})

function failEverywhere() {
  for (let i = 0; i < 100; i++) expect(limit.tryLogin(`10.0.1.${i}`, wrong, 0).delay).toBe(0)
}

describe('loginAddress', () => {
  const event = (forwarded?: string) => ({
    req: { ip: '172.17.0.1', headers: new Headers(forwarded ? { 'x-forwarded-for': forwarded } : {}) },
  }) as never

  it('ignores X-Forwarded-For, unless there is a trusted proxy', () => {
    expect(limit.loginAddress(event('1.1.1.1, 192.168.1.5'))).toBe('172.17.0.1')
    config.trustedProxy = true
    // what the proxy added, not what the client sent
    expect(limit.loginAddress(event('1.1.1.1, 192.168.1.5'))).toBe('192.168.1.5')
    expect(limit.loginAddress(event())).toBe('172.17.0.1')
    expect(limit.loginAddress(event('2001:db8::1'))).toBe('2001:db8::1')
    for (const other of ['unknown', '1.1.1.1, ', '1.1.1.1:443', 'x'.repeat(5000)]) expect(limit.loginAddress(event(other))).toBe('172.17.0.1')
  })
})
