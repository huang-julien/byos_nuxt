import { defineHandler } from 'nuxt/server'
import { dismissNotices } from '../../../utils/byos/store'

export default defineHandler(async () => {
  await dismissNotices()
  return { ok: true }
})
