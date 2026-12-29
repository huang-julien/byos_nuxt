import { assertBodySize } from 'nitro/h3'
import { defineHandler, getRequestIP, getRequestURL, useRuntimeConfig } from 'nuxt/server'
import { isLoggedIn, logOut, passwordProblem, refuseWrite } from '../utils/auth/auth'

const DEVICE_ROUTES = ['/api/setup', '/api/display', '/api/log']
const LOGIN_ROUTES = ['/api/login', '/favicon.svg', '/favicon.ico', '/robots.txt']
const LOGIN_ASSETS = ['/_nuxt/', '/_fonts/', '/api/_nuxt_icon/']
const SESSION_ROUTE = '/api/_auth/session'
const CONFIG_ROUTE = '/api/admin/config'
const DEV_ROUTES = /^\/(?:__trmnl__|__nuxt|_nuxt|_storybook|@)/
const LOOPBACK = /^(?:(?:::ffff:)?127\.|::1$)/i
const MAX_BODY_BYTES = 64 * 1024
const MAX_CONFIG_BYTES = 1024 * 1024

export default defineHandler(async (event) => {
  const { trmnl } = useRuntimeConfig()
  const { pathname } = getRequestURL(event)
  const { method } = event.req
  const savesConfig = pathname === CONFIG_ROUTE && method === 'PUT'
  if (pathname.startsWith('/api/') && !savesConfig) assertBodySize(event, MAX_BODY_BYTES)

  const isImage = pathname.startsWith(`${trmnl.imagePath}/`)
  if (isImage || DEVICE_ROUTES.includes(pathname)) return
  if (import.meta.dev && DEV_ROUTES.test(pathname) && LOOPBACK.test(getRequestIP(event) || '')) return

  const problem = passwordProblem()
  if (problem) {
    if (problem !== warned) console.warn(`[login] ${problem}`)
    warned = problem
    return new Response(problem, { status: 503 })
  }

  if (pathname.startsWith('/api/') && method !== 'GET' && method !== 'HEAD') {
    const refused = refuseWrite(event)
    if (refused) return Response.json({ message: refused.message }, { status: refused.status })
  }
  if (LOGIN_ROUTES.includes(pathname) || LOGIN_ASSETS.some(path => pathname.startsWith(path))) return

  if (pathname === SESSION_ROUTE && method === 'DELETE') {
    await logOut(event)
    return { loggedOut: true }
  }

  const loggedIn = await isLoggedIn(event)
  if (pathname === '/login') {
    return loggedIn ? new Response(null, { status: 302, headers: { location: '/' } }) : undefined
  }
  if (loggedIn) {
    if (savesConfig) assertBodySize(event, MAX_CONFIG_BYTES)
    return
  }

  if (pathname.startsWith('/api/')) return Response.json({ message: 'Log in first' }, { status: 401 })
  return new Response(null, { status: 302, headers: { location: '/login' } })
})

let warned = ''
