import { defineHandler } from 'nuxt/server'
import { defineTrmnlLogHandler } from '#trmnl/server'
import { addLogs, isDeviceKey, readDevices } from '../utils/byos/devices'
import { ImportFailedError, importReady } from '../utils/importing/importing'

export default defineHandler(async (event) => {
  // in `verifyKey` it would be taken as a no. Another error of the storage comes back there
  await importReady().catch((error: unknown) => {
    if (error instanceof ImportFailedError) throw error
  })
  return keepLogs(event)
})

const keepLogs = defineTrmnlLogHandler((_event, device, logs) => addLogs(device.id, logs), {
  // it throws when the keys cannot be read, which nuxt-trmnl takes as a no
  verifyKey: async (_event, device, key) => isDeviceKey(await readDevices(), device.id, key),
})
