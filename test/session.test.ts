import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Connection } from '#byos'

const connection = (key = 'umami:a:1'): Connection => ({ id: key.split(':')[1]!, key, name: 'Umami', settings: {} })

let sessions: typeof import('../server/utils/sources/session')
beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  sessions = await import('../server/utils/sources/session')
})
afterEach(() => {
  vi.useRealTimers()
})

/** Logs in with a session that is another number each time, after a moment. */
function counter(seconds = 60) {
  let count = 0
  return vi.fn(async () => {
    await new Promise(resolve => setTimeout(resolve, 10))
    return { session: ++count, seconds }
  })
}
const run = <T>(promise: Promise<T>) => {
  promise.catch(() => {})
  return vi.advanceTimersByTimeAsync(100).then(() => promise)
}
const echo = async (session: number) => session

describe('withSession', () => {
  it('logs in once for calls at the same time, and keeps the session for its time', async () => {
    const login = counter()
    const call = () => sessions.withSession(connection(), login, echo)
    expect(await run(Promise.all(Array.from({ length: 6 }, call)))).toEqual([1, 1, 1, 1, 1, 1])
    await vi.advanceTimersByTimeAsync(59_000)
    expect(await run(call())).toBe(1)
    expect(login).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(await run(call())).toBe(2)
    expect(login).toHaveBeenCalledTimes(2)
  })

  it('gives both calls the connection', async () => {
    const login = vi.fn(async (_connection: Connection) => ({ session: 'x', seconds: 60 }))
    const use = vi.fn(async (_session: string, _connection: Connection) => 'done')
    expect(await sessions.withSession(connection(), login, use)).toBe('done')
    expect(login).toHaveBeenCalledWith(connection())
    expect(use).toHaveBeenCalledWith('x', connection())
  })

  it.each([
    ['the class', () => new sessions.SessionExpired('expired')],
    ['its name, from another copy of the module', () => Object.assign(new Error('expired'), { name: 'SessionExpired' })],
  ])('logs in again once for all the calls that find it expired, known by %s', async (_name, expired) => {
    const login = counter()
    const use = vi.fn(async (session: number) => {
      if (session === 1) throw expired()
      return session
    })
    const calls = Array.from({ length: 6 }, () => sessions.withSession(connection(), login, use))
    expect(await run(Promise.all(calls))).toEqual([2, 2, 2, 2, 2, 2])
    expect(login).toHaveBeenCalledTimes(2)
    expect(use).toHaveBeenCalledTimes(12)
  })

  it('does not discard a session that is newer than the one that expired', async () => {
    const login = counter()
    const use = (wait: number) => async (session: number) => {
      await new Promise(resolve => setTimeout(resolve, wait))
      if (session === 1) throw new sessions.SessionExpired()
      return session
    }
    const fast = sessions.withSession(connection(), login, use(1))
    const slow = sessions.withSession(connection(), login, use(30))
    expect(await run(Promise.all([fast, slow]))).toEqual([2, 2])
    expect(login).toHaveBeenCalledTimes(2)
  })

  it('throws the second expiry, and any other error at once', async () => {
    const login = counter()
    const expired = vi.fn(async () => Promise.reject(new sessions.SessionExpired('no')))
    await expect(run(sessions.withSession(connection(), login, expired))).rejects.toBeInstanceOf(sessions.SessionExpired)
    expect(expired).toHaveBeenCalledTimes(2)
    const broken = vi.fn(async () => Promise.reject(new Error('broken')))
    await expect(run(sessions.withSession(connection(), login, broken))).rejects.toThrow('broken')
    expect(broken).toHaveBeenCalledTimes(1)
  })

  it('remembers a failed login for 30 seconds, or until the connection changes', async () => {
    const error = new Error('wrong password')
    const login = vi.fn(async () => Promise.reject(error))
    const call = (key?: string) => run(sessions.withSession(connection(key), login, echo))
    await expect(call()).rejects.toBe(error)
    await expect(call()).rejects.toBe(error)
    expect(login).toHaveBeenCalledTimes(1)
    await expect(call('umami:a:2')).rejects.toBe(error)
    expect(login).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(30_000)
    await expect(call('umami:a:2')).rejects.toBe(error)
    expect(login).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(await run(sessions.withSession(connection('umami:a:2'), counter(), echo))).toBe(1)
  })

  it('is not stuck after a login that throws before it answers', async () => {
    const login = vi.fn((): Promise<{ session: number, seconds: number }> => { throw new Error('no address') })
    const call = () => run(sessions.withSession(connection(), login, echo))
    await expect(call()).rejects.toThrow('no address')
    await vi.advanceTimersByTimeAsync(30_000)
    login.mockImplementation(async () => ({ session: 1, seconds: 60 }))
    expect(await call()).toBe(1)
  })

  it('keeps connections apart, and forgets the session of an earlier revision', async () => {
    const [a, b] = [counter(), counter()]
    const call = (key: string, login: typeof a) => run(sessions.withSession(connection(key), login, echo))
    await call('umami:a:1', a)
    await call('umami:b:1', b)
    await call('other:a:1', b)
    expect([a, b].map(login => login.mock.calls.length)).toEqual([1, 2])
    await call('umami:a:2', a)
    // a call that started before the change does not take the place of the new one
    await call('umami:a:1', a)
    expect(a).toHaveBeenCalledTimes(3)
    await call('umami:a:2', a)
    await call('umami:b:1', b)
    expect(a).toHaveBeenCalledTimes(3)
    expect(b).toHaveBeenCalledTimes(2)
  })

  it('keeps 100 sessions, and drops the one used longest ago', async () => {
    const login = counter(3600)
    const call = (id: number) => run(sessions.withSession(connection(`umami:c${id}:1`), login, echo))
    for (let id = 0; id < 100; id++) await call(id)
    await call(0)
    expect(login).toHaveBeenCalledTimes(100)
    await call(100)
    await call(0)
    expect(login).toHaveBeenCalledTimes(101)
    await call(1)
    expect(login).toHaveBeenCalledTimes(102)
  })

  it('does not drop a connection that is logging in', async () => {
    const slow = vi.fn(() => new Promise<{ session: string, seconds: number }>(resolve => setTimeout(() => resolve({ session: 'slow', seconds: 3600 }), 60_000)))
    const call = () => sessions.withSession(connection('umami:slow:1'), slow, async session => session)
    const first = call()
    for (let id = 0; id < 101; id++) await sessions.withSession(connection(`umami:c${id}:1`), async () => ({ session: id, seconds: 60 }), echo)
    const second = call()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await Promise.all([first, second])).toEqual(['slow', 'slow'])
    expect(slow).toHaveBeenCalledTimes(1)
  })
})
