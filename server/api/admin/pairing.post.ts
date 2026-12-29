import { defineHandler, readBody } from 'nuxt/server'
import { setPairing } from '../../utils/byos/devices'

export default defineHandler(async (event) => {
  const body = await readBody(event) as { open?: unknown } | undefined
  const until = await setPairing(body?.open === true)
  return { pairingUntil: until ? new Date(until).toISOString() : null }
})
