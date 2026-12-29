import { createError, defineHandler, getRouterParam } from 'nuxt/server'
import { isDeviceId, removeDevice } from '../../../utils/byos/devices'

export default defineHandler(async (event) => {
  const id = getRouterParam(event, 'id', { decode: true })
  if (!isDeviceId(id)) throw createError({ status: 400, message: 'The id of a device is a MAC address' })
  if (!await removeDevice(id)) throw createError({ status: 404, message: 'Unknown device' })
  return { ok: true }
})
