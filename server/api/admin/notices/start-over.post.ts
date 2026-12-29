import { createError, defineHandler, readBody } from 'nuxt/server'
import { startOver } from '../../../utils/byos/store'

export default defineHandler(async (event) => {
  const body = await readBody(event) as { file?: unknown } | undefined
  if (typeof body?.file !== 'string') throw createError({ status: 400, message: '`file` has to be the name of a damaged file' })
  if (!await startOver(body.file)) throw createError({ status: 404, message: 'This file does not wait to be started over' })
  return { ok: true }
})
