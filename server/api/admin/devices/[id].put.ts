import { createError, defineHandler, getRouterParam, readBody } from 'nuxt/server'
import { MAX_CLOUD_KEY_LENGTH, MAX_NAME_LENGTH } from '#byos'
import type { DeviceUpdate } from '#byos'
import { screenFiles } from '../../../utils/byos/byos'
import { readConfig } from '../../../utils/byos/config'
import { isDeviceId, updateDevice } from '../../../utils/byos/devices'

export default defineHandler(async (event) => {
  const id = getRouterParam(event, 'id', { decode: true })
  if (!isDeviceId(id)) throw createError({ status: 400, message: 'The id of a device is a MAC address' })
  const body = (await readBody(event) || {}) as DeviceUpdate

  const { playlists } = await readConfig(screenFiles())
  const result = await updateDevice(id, body, playlists.map(playlist => playlist.id))
  if (result === 'unknown-device') throw createError({ status: 404, message: 'Unknown device' })
  if (result === 'unknown-playlist') throw createError({ status: 400, message: 'Unknown playlist' })
  if (result === 'long-name') throw createError({ status: 400, message: `The name is longer than ${MAX_NAME_LENGTH} characters` })
  if (result === 'long-key') throw createError({ status: 400, message: `The API key is longer than ${MAX_CLOUD_KEY_LENGTH} characters` })
  return { ok: true }
})
