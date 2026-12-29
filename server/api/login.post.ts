import { createError, defineHandler, readBody } from 'nuxt/server'
import { isAdminPassword, logIn } from '../utils/auth/auth'
import { loginAddress, tryLogin } from '../utils/auth/login-limit'

export default defineHandler(async (event) => {
  const body = await readBody(event) as { password?: unknown } | undefined
  const password = typeof body?.password === 'string' ? body.password : ''

  const { ok, wait, delay } = tryLogin(loginAddress(event), await isAdminPassword(password))
  if (delay) await new Promise(resolve => setTimeout(resolve, delay))
  if (ok) {
    await logIn(event)
    return { ok }
  }

  if (!wait) throw createError({ status: 401, message: 'Wrong password' })
  const minutes = Math.ceil(wait / 60000)
  throw createError({
    status: 429,
    message: `Too many wrong passwords. Try again in ${minutes} minute${minutes > 1 ? 's' : ''}.`,
  })
})
