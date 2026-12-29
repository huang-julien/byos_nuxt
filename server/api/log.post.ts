import { defineHandler } from 'nuxt/server'
import { defineTrmnlLogHandler } from '#trmnl/server'
import { addLogs, isDeviceKey, readDevices } from '../utils/byos/devices'
import { ImportFailedError, importReady } from '../utils/importing/importing'

export default defineHandler(async (event) => {
  // before `verifyKey`, where this error would be taken as a wrong key
  await importReady().catch((error: unknown) => {
    if (error instanceof ImportFailedError) throw error
  })
  return keepLogs(event)
})

const keepLogs = defineTrmnlLogHandler((_event, device, logs) => addLogs(device.id, logs), {
  verifyKey: async (_event, device, key) => isDeviceKey(await readDevices(), device.id, key),
})
