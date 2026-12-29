import { defineHandler } from 'nuxt/server'
import { dismissNotices } from '../../../utils/store'

export default defineHandler(async () => {
  await dismissNotices()
  return { ok: true }
})
