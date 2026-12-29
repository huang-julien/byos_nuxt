import { isIP, isIPv6 } from 'node:net'
import { getRequestHeader, getRequestIP, useRuntimeConfig } from 'nuxt/server'
import type { RequestEvent } from 'nuxt/server'

export interface LoginAttempt {
  ok: boolean
  /** How long the address has to wait before it can try again, in ms. */
  wait: number
  /** How long to hold the answer back, in ms. */
  delay: number
}

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

/** Failures an address can make before it has to wait. */
const FREE_FAILURES = 5
/** Wait after the next failure, doubled by each one that follows. */
const FIRST_WAIT = MINUTE
const LONGEST_WAIT = HOUR
/** An address is forgotten after this long without a failure. */
const MEMORY = 24 * HOUR
/** Failures of all addresses together in an hour, against guesses spread over many of them. */
const MAX_FAILURES_PER_HOUR = 100
/** Time between two answers past that, however many are asked for at once. */
const SLOW_ANSWER = 5 * 1000
/** Answers that can wait their turn, so 30 s at most. The next login is refused at once, whatever its password. */
const MAX_QUEUE = 6
const MAX_ADDRESSES = 10_000

/**
 * Whether a login goes through: its password is right, and its address does not have to wait.
 * Nothing is awaited in here: requests sent at the same time cannot slip between the limit and the count.
 */
export function tryLogin(ip: string, isRight: boolean, now = Date.now()): LoginAttempt {
  // from the oldest to the latest failure
  for (const [key, { last }] of addresses) {
    if (now - last <= MEMORY) break
    addresses.delete(key)
  }
  if (now - everyone.since > HOUR) everyone = { failures: 0, since: now }

  const key = network(ip)
  const address = addresses.get(key) || { failures: 0, last: now, lockedUntil: 0 }
  // a right guess looks the same as a wrong one
  if (address.lockedUntil > now) return { ok: false, wait: address.lockedUntil - now, delay: 0 }

  // others cannot slow the admin down where they logged in before: only the limit of the address counts there
  const isSlow = everyone.failures >= MAX_FAILURES_PER_HOUR && !known.has(key)
  const delay = isSlow ? Math.max(0, lastAnswerAt - now) + SLOW_ANSWER : 0
  if (delay > MAX_QUEUE * SLOW_ANSWER) return { ok: false, wait: delay - MAX_QUEUE * SLOW_ANSWER, delay: 0 }
  if (isSlow) lastAnswerAt = now + delay

  if (isRight) {
    addresses.delete(key)
    known.add(key)
    return { ok: true, wait: 0, delay }
  }

  everyone.failures++
  const failures = address.failures + 1
  const wait = failures < FREE_FAILURES ? 0 : Math.min(LONGEST_WAIT, FIRST_WAIT * 2 ** (failures - FREE_FAILURES))
  addresses.delete(key)
  addresses.set(key, { failures, last: now, lockedUntil: now + wait })
  if (addresses.size > MAX_ADDRESSES) addresses.delete(addresses.keys().next().value!)
  if (wait) console.warn(`[login] Too many wrong passwords from ${ip}, refused for ${Math.ceil(wait / 1000)} s`)
  return { ok: false, wait, delay }
}

/**
 * The address a login comes from: the one of the connection, or the one the trusted proxy saw.
 * A proxy adds it at the end of `X-Forwarded-For`: whoever sends the request can write what is before.
 */
export function loginAddress(event: RequestEvent) {
  const forwarded = useRuntimeConfig().trustedProxy
    ? getRequestHeader(event, 'x-forwarded-for')?.split(',').at(-1)?.trim()
    : ''
  return forwarded && isIP(forwarded) ? forwarded : getRequestIP(event) || ''
}

const addresses = new Map<string, { failures: number, last: number, lockedUntil: number }>()
/** Where the right password came from since the server started. */
const known = new Set<string>()
let everyone = { failures: 0, since: 0 }
/** When the last answer of the queue is sent, in ms. */
let lastAnswerAt = 0

/** An IPv6 network hands out as many addresses as one likes: its first half is what counts. */
function network(ip: string) {
  const mapped = ip.replace(/^::ffff:(?=\d+\.)/i, '')
  if (!isIPv6(mapped)) return mapped
  const [head = '', tail] = mapped.split('::')
  const groups = head ? head.split(':') : []
  const rest = tail ? tail.split(':') : []
  const all = tail === undefined ? groups : [...groups, ...Array<string>(Math.max(0, 8 - groups.length - rest.length)).fill('0'), ...rest]
  return all.slice(0, 4).map(group => Number.parseInt(group, 16).toString(16)).join(':')
}
