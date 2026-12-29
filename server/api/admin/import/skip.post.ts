import { createError, defineHandler } from 'nuxt/server'
import { skipImport } from '../../../utils/importing/importing'

/** Gives up a failed import: the server starts empty, and answers how it went. */
export default defineHandler(async () => {
  const status = await skipImport()
  if (!status) throw createError({ status: 409, message: 'There is no failed import to skip' })
  return status
})
