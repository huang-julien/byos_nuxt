import { defineHandler, useRuntimeConfig } from 'nuxt/server'
import type { RequestEvent } from 'nuxt/server'
import { defineTrmnlDisplayHandler, nextTrmnlPlaylistScreen } from '#trmnl/server'
import type { TrmnlDevice, TrmnlPlaylistItem } from '#trmnl/server'
import { CLOUD_REF, playlistOrDefault } from '#byos'
import type { ShowingRef, StoredDevices } from '#byos'
import { UNAVAILABLE_SCREEN, screenFiles, welcomeScreen } from '../utils/byos/byos'
import { readConfig, resolveItem } from '../utils/byos/config'
import { isDeviceKey, noteDevice, readDevices, savePosition, upcomingItems } from '../utils/byos/devices'
import { ImportFailedError } from '../utils/importing/importing'
import { BlockedFileError } from '../utils/byos/store'

export default defineHandler(async (event) => {
  try {
    event.context.devices = await readDevices()
  }
  catch (error) {
    if (error instanceof ImportFailedError) throw error
    if (!(error instanceof BlockedFileError)) console.error('[byos] The devices cannot be read:', error)
    return { status: 0, refresh_rate: useRuntimeConfig().trmnl.refreshRate }
  }
  return display(event)
})

const display = defineTrmnlDisplayHandler(async (event, device) => {
  try {
    return await screenOf(event, device)
  }
  catch (error) {
    console.error(`[byos] ${device.id} cannot be sent a screen:`, error)
  }
}, {
  verifyKey: (event, device, key) => isDeviceKey(devicesOf(event), device.id, key),
})

const devicesOf = (event: RequestEvent) => event.context.devices as StoredDevices

async function screenOf(event: RequestEvent, device: TrmnlDevice) {
  const known = devicesOf(event)[device.id]!
  if (known.pending) {
    await noteDevice(device, 'welcome')
    return { ...welcomeScreen(event, known.name || device.friendlyId, true), refreshRate: 60 }
  }

  const config = await readConfig(screenFiles())
  const playlist = playlistOrDefault(config, known.playlist)
  const items = await upcomingItems(device.id, playlist)
  const upcoming = items.flatMap((item): Array<{ id: string, entry: TrmnlPlaylistItem }> => {
    if (item.ref === CLOUD_REF) return known.cloudKey ? [{ id: item.id, entry: { cloud: known.cloudKey } }] : []
    if (!resolveItem(config, item.ref)) return []
    return [{ id: item.id, entry: { screen: 'byos', props: { item: item.ref }, refreshRate: (item.minutes ?? config.minutes) * 60 } }]
  })

  const next = await nextTrmnlPlaylistScreen(device, upcoming.map(({ entry }) => entry), {
    storage: {
      getItem: () => -1,
      setItem: (_key, index) => savePosition(device.id, playlist, upcoming[index]!.id),
    },
  })
  if (next) {
    await noteDevice(device, next.image ? CLOUD_REF : next.props!.item as ShowingRef)
    return next
  }

  if (playlist.items.length) {
    await noteDevice(device, 'unavailable')
    return { ...UNAVAILABLE_SCREEN, refreshRate: config.minutes * 60 }
  }
  await noteDevice(device, 'welcome')
  return { ...welcomeScreen(event, known.name || device.friendlyId), refreshRate: 60 }
}
