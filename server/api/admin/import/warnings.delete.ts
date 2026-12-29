import { defineHandler } from 'nuxt/server'
import { dismissImportWarnings } from '../../../utils/importing/importing'

export default defineHandler(async () => {
  await dismissImportWarnings()
  return { ok: true }
})
