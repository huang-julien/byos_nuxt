import { lookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'

/** What a screen shows, or why its data cannot be read. `asOf` is set for old data: when it was loaded, in ms. */
type Loaded<T> = { ok: true, data: T, asOf?: number } | { ok: false, error: string }

interface Cached<T> {
  value: T
  /** When it was loaded, in ms. */
  at: number
  /** Whether it is older than asked for, because its reload failed or takes long. */
  stale: boolean
}

interface SourceOptions {
  /** The `Accept` header. */
  accept?: string
  /** Other headers, such as `Authorization`. */
  headers?: Record<string, string>
  /** Reads addresses of the local network too. */
  allowPrivate?: boolean
}

interface Entry {
  loaded?: { at: number, value: unknown }
  failed?: { at: number, error: unknown }
  pending?: Promise<unknown>
}

const MAX_ENTRIES = 200
const MAX_STALE = 24 * 60 * 60 * 1000
/** How long an old value is held back for the new one. */
const RELOAD_WAIT = 1500
const ERROR_TTL = 60 * 1000
const FETCH_TIMEOUT = 8000
const MAX_BYTES = 2 * 1024 * 1024
const MAX_REDIRECTS = 5
const PRIVATE_IPV4: Array<[network: string, prefix: number]> = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
]
// `64:ff9b::` and `2002::` carry an IPv4 address, which could be a private one
const PRIVATE_IPV6: Array<[network: string, prefix: number]> = [
  ['::', 128], ['::1', 128], ['64:ff9b::', 96], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8],
]

/**
 * The value of `load`, kept for `seconds`. An older one, up to a day, is only served when its reload fails or takes long.
 * Callers of the same key share one load, and a failed load is not tried again for a minute.
 */
export async function cachedSource<T>(key: string, seconds: number, load: () => Promise<T>): Promise<Cached<T>> {
  const now = Date.now()
  const entry = entries.get(key) || {}
  // the entries are kept from the least to the most recently used
  entries.delete(key)
  entries.set(key, entry)
  if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value!)

  const age = entry.loaded ? now - entry.loaded.at : Infinity
  const answer = () => {
    const { value, at } = entry.loaded!
    return { value: value as T, at, stale: Date.now() - at >= seconds * 1000 }
  }
  if (age < seconds * 1000) return answer()
  if (!entry.pending && !(entry.failed && now - entry.failed.at < ERROR_TTL)) entry.pending = refresh(entry, load)
  if (age < MAX_STALE) {
    await Promise.race([entry.pending, new Promise(resolve => setTimeout(resolve, RELOAD_WAIT))])
    return answer()
  }
  await entry.pending
  if (entry.failed) throw entry.failed.error
  return answer()
}

/** The result of `load`, or a message short enough for a screen when it fails. */
export async function loadSource<T>(load: () => Promise<Cached<T>>): Promise<Loaded<T>> {
  try {
    const { value, at, stale } = await load()
    return { ok: true, data: value, asOf: stale ? at : undefined }
  }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { ok: false, error: /abort|timeout/i.test(message) ? 'No answer in time' : message.slice(0, 120) }
  }
}

/**
 * The body of a web address, up to 2 MB. Private network addresses are refused, redirects included,
 * unless `allowPrivate` is set. A redirect to another server gets none of the `headers`.
 */
export async function fetchSource(address: string, { accept = '*/*', headers = {}, allowPrivate = false }: SourceOptions = {}): Promise<string> {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT)
  let url = new URL(address)
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!/^https?:$/.test(url.protocol)) throw new Error(`${url.protocol} addresses cannot be read`)
    if (!allowPrivate) await assertPublic(url, signal)
    const response = await fetch(url, { headers: { ...headers, accept, 'user-agent': 'byos-nuxt' }, redirect: 'manual', signal })
    const location = response.status >= 300 && response.status < 400 && response.headers.get('location')
    if (response.ok) return readBody(response, url)
    await response.body?.cancel()
    if (!location) throw new Error(`${url.host} answered ${response.status}`)
    const next = new URL(location, url)
    if (next.origin !== url.origin) headers = {}
    url = next
  }
  throw new Error(`${url.host} redirects too many times`)
}

const entries = new Map<string, Entry>()

const privateAddresses = new BlockList()
for (const [network, prefix] of PRIVATE_IPV4) privateAddresses.addSubnet(network, prefix, 'ipv4')
for (const [network, prefix] of PRIVATE_IPV6) privateAddresses.addSubnet(network, prefix, 'ipv6')

// never rejects: a background reload has nobody to catch its error
async function refresh(entry: Entry, load: () => Promise<unknown>) {
  try {
    // not called at once: it can throw before `pending` is set, which would then never be cleared
    const value = await Promise.resolve().then(load)
    entry.loaded = { value, at: Date.now() }
    entry.failed = undefined
  }
  catch (error) {
    entry.failed = { error, at: Date.now() }
  }
  entry.pending = undefined
}

async function assertPublic(url: URL, signal: AbortSignal) {
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const addresses = isIP(host) ? [host] : await resolveHost(host, signal)
  if (addresses.some(address => privateAddresses.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4'))) {
    throw new Error(`${url.host} is on a private network: set NUXT_ALLOW_PRIVATE_URLS=true to read it`)
  }
}

// a DNS lookup cannot be aborted, only given up on
async function resolveHost(host: string, signal: AbortSignal) {
  const timeout = new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
  const found = await Promise.race([lookup(host, { all: true }), timeout])
  return found.map(({ address }) => address)
}

async function readBody(response: Response, url: URL) {
  const decoder = new TextDecoder()
  let size = 0
  let body = ''
  for await (const chunk of response.body || []) {
    size += chunk.byteLength
    // leaving the loop cancels the download
    if (size > MAX_BYTES) throw new Error(`${url.host} sent more than 2 MB`)
    body += decoder.decode(chunk, { stream: true })
  }
  return body + decoder.decode()
}
