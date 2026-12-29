import { defineTrmnlLogHandler } from '#trmnl/server'
import { addLogs, isDeviceKey, readDevices } from '../utils/devices'

export default defineTrmnlLogHandler((_event, device, logs) => addLogs(device.id, logs), {
  // it throws when the keys cannot be read, which nuxt-trmnl takes as a no
  verifyKey: async (_event, device, key) => isDeviceKey(await readDevices(), device.id, key),
})
