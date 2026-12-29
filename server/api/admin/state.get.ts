import { defineHandler } from 'nuxt/server'
import type { ScreenType, State } from '#shared/byos'
import { screenFiles } from '../../utils/byos'
import { readConfig, sanitizeConfig, screenType } from '../../utils/config'
import { listDevices, pairingUntil } from '../../utils/devices'
import { listNotices, unlessBlocked } from '../../utils/store'

export default defineHandler(async (): Promise<State> => {
  const files = screenFiles()
  const until = await unlessBlocked(() => pairingUntil(), 0)
  return {
    now: Date.now(),
    config: await unlessBlocked(() => readConfig(files), sanitizeConfig({}, files)),
    devices: await unlessBlocked(() => listDevices(), []),
    types: Object.fromEntries(files.map(name => [name, screenType(name) || plainType(name)])),
    pairingUntil: until ? new Date(until).toISOString() : null,
    // last: reading the others is what finds the damage
    notices: await listNotices(),
  }
})

/** A file of `screens/` without a form: its name is all there is to show. */
function plainType(name: string): ScreenType {
  return {
    label: name.replace(/[-_]+/g, ' ').replace(/^./, letter => letter.toUpperCase()),
    description: `screens/${name}.vue`,
    icon: 'i-lucide-file-code',
    fields: [],
  }
}
