import { lookup } from 'node:dns/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cachedSource, fetchSource, loadSource } from '../server/utils/sources/cache'

vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }))

const MINUTE = 60 * 1000
const fetchMock = vi.fn<typeof fetch>()
let key = 0

const resolvesTo = (...addresses: string[]) => vi.mocked(lookup).mockResolvedValue(addresses.map(address => ({ address, family: 4 })) as never)
const redirect = (location: string) => new Response(null, { status: 302, headers: { location } })

beforeEach(() => {
  key++
  vi.useFakeTimers()
  vi.stubGlobal('fetch', fetchMock.mockReset())
  resolvesTo('93.184.216.34')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('cachedSource', () => {
  const value = async <T>(...args: Parameters<typeof cachedSource<T>>) => (await cachedSource(...args)).value
  const down = async () => { throw new Error('down') }

  it('shares one load between callers', async () => {
    const load = vi.fn(async () => 'value')
    expect(await Promise.all([value(`${key}`, 60, load), value(`${key}`, 60, load)])).toEqual(['value', 'value'])
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('remembers a failure for a minute', async () => {
    const load = vi.fn(async () => 'back').mockRejectedValueOnce(new Error('down'))
    await expect(cachedSource(`${key}`, 60, load)).rejects.toThrow('down')
    await expect(cachedSource(`${key}`, 60, load)).rejects.toThrow('down')
    expect(load).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(MINUTE)
    expect(await value(`${key}`, 60, load)).toBe('back')
  })

  it('is not stuck after a load that throws before it answers', async () => {
    const load = vi.fn((): Promise<string> => { throw new Error('no address') })
    await expect(cachedSource(`${key}`, 60, load)).rejects.toThrow('no address')
    vi.advanceTimersByTime(MINUTE)
    load.mockImplementation(async () => 'back')
    expect(await value(`${key}`, 60, load)).toBe('back')
  })

  it('waits for the new value when the old one is too old', async () => {
    await cachedSource(`${key}`, 60, async () => 'old')
    vi.advanceTimersByTime(60 * MINUTE)
    const load = vi.fn(() => new Promise<string>(resolve => setTimeout(resolve, 1000, 'new')))
    const answers = Promise.all([cachedSource(`${key}`, 60, load), cachedSource(`${key}`, 60, load)])
    await vi.advanceTimersByTimeAsync(1000)
    const fresh = { value: 'new', at: Date.now(), stale: false }
    expect(await answers).toEqual([fresh, fresh])
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('serves the old value when the reload takes long, and the new one after that', async () => {
    const at = Date.now()
    await cachedSource(`${key}`, 60, async () => 'old')
    vi.advanceTimersByTime(2 * MINUTE)
    const load = vi.fn(() => new Promise<string>(resolve => setTimeout(resolve, 5000, 'new')))
    let answer: unknown
    void cachedSource(`${key}`, 60, load).then(result => (answer = result))
    await vi.advanceTimersByTimeAsync(1400)
    expect(answer).toBeUndefined()
    await vi.advanceTimersByTimeAsync(100)
    expect(answer).toEqual({ value: 'old', at, stale: true })
    await vi.advanceTimersByTimeAsync(3500)
    expect(await cachedSource(`${key}`, 60, load)).toMatchObject({ value: 'new', stale: false })
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('serves an old value for a day when the reload fails', async () => {
    const at = Date.now()
    await cachedSource(`${key}`, 60, async () => 'old')
    vi.advanceTimersByTime(2 * MINUTE)
    // at once: no timer moves here
    expect(await cachedSource(`${key}`, 60, down)).toEqual({ value: 'old', at, stale: true })
    expect(await cachedSource(`${key}`, 60, down)).toEqual({ value: 'old', at, stale: true })
    await vi.advanceTimersByTimeAsync(24 * 60 * MINUTE)
    await expect(cachedSource(`${key}`, 60, down)).rejects.toThrow('down')
  })

  it('forgets the least recently used entries', async () => {
    const used = vi.fn(async () => 'used')
    const unused = vi.fn(async () => 'unused')
    await cachedSource(`${key}:used`, 60, used)
    await cachedSource(`${key}:unused`, 60, unused)
    for (let index = 0; index < 198; index++) await cachedSource(`${key}:${index}`, 60, async () => index)
    // the oldest of the 200, until it is read again
    await cachedSource(`${key}:used`, 60, used)
    await cachedSource(`${key}:one-more`, 60, async () => 'one more')
    await cachedSource(`${key}:used`, 60, used)
    expect(used).toHaveBeenCalledTimes(1)
    await cachedSource(`${key}:unused`, 60, unused)
    expect(unused).toHaveBeenCalledTimes(2)
  })
})

describe('loadSource', () => {
  it('has the time of a stale value only', async () => {
    const load = async () => 'value'
    expect(await loadSource(() => cachedSource(`${key}`, 60, load))).toEqual({ ok: true, data: 'value', asOf: undefined })
    const at = Date.now()
    vi.advanceTimersByTime(2 * MINUTE)
    const down = async () => { throw new Error('down') }
    expect(await loadSource(() => cachedSource(`${key}`, 60, down))).toEqual({ ok: true, data: 'value', asOf: at })
    expect(await loadSource(() => cachedSource(`${key}:none`, 60, down))).toEqual({ ok: false, error: 'down' })
  })
})

describe('fetchSource', () => {
  it('reads a public address', async () => {
    fetchMock.mockResolvedValue(new Response('hello'))
    expect(await fetchSource('https://example.com/feed', { accept: 'text/xml' })).toBe('hello')
  })

  it.each([
    'http://127.0.0.1/', 'http://2130706433/', 'http://10.1.2.3/', 'http://169.254.169.254/', 'http://192.168.1.1/',
    'http://[::1]/', 'http://[fe80::1]/', 'http://[fd00::1]/', 'http://[::ffff:127.0.0.1]/',
  ])('refuses %s', async (url) => {
    await expect(fetchSource(url)).rejects.toThrow('private network')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuses a name with any private address', async () => {
    resolvesTo('93.184.216.34', '10.0.0.1')
    await expect(fetchSource('https://example.com/')).rejects.toThrow('private network')
  })

  it('checks where a redirect goes', async () => {
    fetchMock.mockResolvedValueOnce(redirect('/moved')).mockResolvedValueOnce(redirect('http://127.0.0.1/admin'))
    await expect(fetchSource('https://example.com/')).rejects.toThrow('127.0.0.1 is on a private network')
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(['https://example.com/', 'https://example.com/moved'])
  })

  it('keeps the headers to the server they are for', async () => {
    fetchMock.mockResolvedValueOnce(redirect('/moved')).mockResolvedValueOnce(redirect('https://other.example/'))
      .mockResolvedValueOnce(redirect('https://example.com/')).mockResolvedValueOnce(new Response('hello'))
    await fetchSource('https://example.com/', { headers: { authorization: 'Bearer token' } })
    expect(fetchMock.mock.calls.map(([, init]) => init.headers.authorization)).toEqual(['Bearer token', 'Bearer token', undefined, undefined])
  })

  it('stops after five redirects', async () => {
    fetchMock.mockImplementation(async () => redirect('/again'))
    await expect(fetchSource('https://example.com/')).rejects.toThrow('redirects too many times')
    expect(fetchMock).toHaveBeenCalledTimes(6)
  })

  it('reads private addresses once allowed', async () => {
    fetchMock.mockResolvedValue(new Response('home'))
    expect(await fetchSource('http://192.168.1.10/', { allowPrivate: true })).toBe('home')
  })

  it('stops a download over 2 MB', async () => {
    const cancel = vi.fn()
    const chunk = new Uint8Array(512 * 1024)
    const body = new ReadableStream({ pull: controller => controller.enqueue(chunk), cancel })
    fetchMock.mockResolvedValue(new Response(body))
    await expect(fetchSource('https://example.com/')).rejects.toThrow('more than 2 MB')
    expect(cancel).toHaveBeenCalled()
  })

  it('says which answer it got', async () => {
    fetchMock.mockResolvedValue(new Response('no', { status: 503 }))
    await expect(fetchSource('https://example.com/')).rejects.toThrow('example.com answered 503')
  })
})
