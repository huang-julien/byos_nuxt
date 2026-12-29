import { defineHandler } from 'nuxt/server'
import type { ImportStatus, ScreenType, State } from '#byos'
import { screenFiles } from '../../utils/byos/byos'
import { connectionTypes, dashboardConfig, envConnection, readConfig, sanitizeConfig, screenType } from '../../utils/byos/config'
import { listDevices, pairingUntil } from '../../utils/byos/devices'
import { importStatus } from '../../utils/importing/importing'
import { listNotices, unlessBlocked } from '../../utils/byos/store'

export default defineHandler(async (): Promise<State> => {
  const files = screenFiles()
  const status = await importStatus()
  const until = await unlessUnreadable(status, () => pairingUntil(), 0)
  return {
    now: Date.now(),
    config: dashboardConfig(await unlessUnreadable(status, () => readConfig(files), sanitizeConfig({}, files))),
    devices: await unlessUnreadable(status, () => listDevices(), []),
    types: Object.fromEntries(files.map(name => [name, screenType(name) || plainType(name)])),
    pairingUntil: until ? new Date(until).toISOString() : null,
    // last: reading the others is what finds the damage
    notices: await unlessUnreadable(status, () => listNotices(), []),
    import: status,
    envConnections: Object.keys(connectionTypes()).filter(type => envConnection(type)),
  }
})

const unlessUnreadable = async <T>({ state }: ImportStatus, read: () => Promise<T>, placeholder: T) =>
  state === 'failed' ? placeholder : unlessBlocked(read, placeholder)

/** A file of `screens/` without a form: its name is all there is to show. */
function plainType(name: string): ScreenType {
  return {
    label: name.replace(/[-_]+/g, ' ').replace(/^./, letter => letter.toUpperCase()),
    description: `screens/${name}.vue`,
    icon: 'i-lucide-file-code',
    fields: [],
  }
}
