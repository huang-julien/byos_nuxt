import { defineTrmnlSetupHandler } from '#trmnl/server'
import { pairDevice } from '../utils/byos/devices'

// The key goes to whoever sends the MAC address of a device: it is given once, while "Pair a device" is open.
export default defineTrmnlSetupHandler((_event, device) => pairDevice(device))
