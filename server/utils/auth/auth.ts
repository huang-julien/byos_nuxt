import { deriveSecret, getCookie, getRequestHeader, getRequestHost, getRequestURL, useRuntimeConfig } from 'nuxt/server'
import type { RequestEvent } from 'nuxt/server'
import { subtle } from 'uncrypto'
import { isSameTrmnlApiKey } from '#trmnl/server'

declare module '#auth-utils' {
  interface User {
    name: string
  }
  interface SecureSessionData {
    passwordKey: string
  }
}

const MIN_PASSWORD_LENGTH = 12
const MIN_SECRET_LENGTH = 32

/** Whether the request comes from a browser that logged in with the password of today. */
export async function isLoggedIn(event: RequestEvent) {
  // reading a session that does not exist would create one, and its cookie
  if (!getCookie(event, String(useRuntimeConfig().session.name))) return false
  const { user, secure } = await getUserSession(event)
  if (user) return secure?.passwordKey === await passwordKey()
  await logOut(event)
  return false
}

/** Why the dashboard stays closed: its password or secret is missing or too short. `undefined` when it can be used. */
export function setupProblem() {
  if (!useRuntimeConfig().adminPassword) return 'Set NUXT_ADMIN_PASSWORD (in .env) and restart to open the dashboard.'
  if (adminPassword().length < MIN_PASSWORD_LENGTH) {
    return `NUXT_ADMIN_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters. Set a longer one (in .env) and restart to open the dashboard.`
  }
  if (String(useRuntimeConfig().appSecret).length < MIN_SECRET_LENGTH) {
    return `Set NUXT_APP_SECRET to at least ${MIN_SECRET_LENGTH} characters (in .env) and restart to open the dashboard.`
  }
}

export async function logIn(event: RequestEvent) {
  // a new session, not the one of an earlier login
  await logOut(event)
  await setUserSession(event, { user: { name: 'admin' }, secure: { passwordKey: await passwordKey() } }, sessionConfig(event))
}

export const logOut = (event: RequestEvent) => clearUserSession(event, sessionConfig(event))

/** Whether this is the password of the dashboard. How long it takes says nothing about how close a guess is. */
export async function isAdminPassword(value: string) {
  return isSameTrmnlApiKey(await hash(value), await hash(adminPassword()))
}

/**
 * Why a request that changes something is refused, if it is: another site sent it, or its body is not JSON.
 * Without `Origin` it is not from a browser of today, and has no cookie to abuse.
 */
export function refuseWrite(event: RequestEvent): { status: number, message: string } | undefined {
  if (!isSameOrigin(event)) return { status: 403, message: 'This request comes from another site' }
  const hasBody = Number(getRequestHeader(event, 'content-length')) > 0 || Boolean(getRequestHeader(event, 'transfer-encoding'))
  const type = getRequestHeader(event, 'content-type')?.split(';')[0]?.trim().toLowerCase()
  if (hasBody && type !== 'application/json') return { status: 415, message: 'Send JSON' }
}

const encode = (value: string) => new TextEncoder().encode(value)
const hash = async (value: string) => hex(await subtle.digest('SHA-256', encode(value)))

// Nuxt reads an env value made of digits as a number
const adminPassword = () => String(useRuntimeConfig().adminPassword)

// browsers ignore secure cookies on plain HTTP, which is how a home network is usually reached
const sessionConfig = (event: RequestEvent) => ({
  cookie: { secure: getRequestURL(event, { xForwardedProto: true }).protocol === 'https:' },
})

async function passwordKey() {
  const secret = encode(await deriveSecret('byos-nuxt:admin'))
  const key = await subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await subtle.sign('HMAC', key, encode(adminPassword())))
}

function hex(buffer: ArrayBuffer) {
  return [...new Uint8Array(buffer)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

function isSameOrigin(event: RequestEvent) {
  const site = getRequestHeader(event, 'sec-fetch-site')
  if (site) return site === 'same-origin'
  const origin = getRequestHeader(event, 'origin')
  if (!origin) return true
  // a page of another site cannot set `X-Forwarded-Host`, which a proxy may send along with a `Host` of its own
  const hosts = [getRequestHost(event), getRequestHost(event, { xForwardedHost: true })]
  return URL.canParse(origin) && hosts.includes(new URL(origin).host)
}
