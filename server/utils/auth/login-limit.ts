import { isIP, isIPv6 } from 'node:net'
import { getRequestHeader, getRequestIP, useRuntimeConfig } from 'nuxt/server'
import type { RequestEvent } from 'nuxt/server'

interface LoginAttempt {
  ok: boolean
  wait: number
  delay: number
}

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

const FREE_FAILURES = 5
const FIRST_WAIT = MINUTE
const LONGEST_WAIT = HOUR
const MEMORY = 24 * HOUR
const MAX_FAILURES_PER_HOUR = 100
const SLOW_ANSWER = 5 * 1000
const MAX_QUEUE = 6
const MAX_ADDRESSES = 10_000

/**
 * Whether a login goes through: its password is right, and its address does not have to wait.
 * Nothing is awaited in here: requests sent at the same time cannot slip between the limit and the count.
 */
export function tryLogin(ip: string, isRight: boolean, now = Date.now()): LoginAttempt {
  for (const [key, { last }] of addresses) {
    if (now - last <= MEMORY) break
    addresses.delete(key)
  }
  if (now - everyone.since > HOUR) everyone = { failures: 0, since: now }

  const key = network(ip)
  const address = addresses.get(key) || { failures: 0, last: now, lockedUntil: 0 }
  // checked before the password counts: a right guess looks the same as a wrong one
  if (address.lockedUntil > now) return { ok: false, wait: address.lockedUntil - now, delay: 0 }

  // `known`: failures from other addresses must not slow the admin down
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
const known = new Set<string>()
let everyone = { failures: 0, since: 0 }
let lastAnswerAt = 0

function network(ip: string) {
  const mapped = ip.replace(/^::ffff:(?=\d+\.)/i, '')
  if (!isIPv6(mapped)) return mapped
  const [head = '', tail] = mapped.split('::')
  const groups = head ? head.split(':') : []
  const rest = tail ? tail.split(':') : []
  const all = tail === undefined ? groups : [...groups, ...Array<string>(Math.max(0, 8 - groups.length - rest.length)).fill('0'), ...rest]
  return all.slice(0, 4).map(group => Number.parseInt(group, 16).toString(16)).join(':')
}
