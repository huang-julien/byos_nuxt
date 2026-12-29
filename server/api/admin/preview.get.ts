import { createError, defineHandler, getQuery } from 'nuxt/server'
import { fetchTrmnlCloudScreen } from '#trmnl/server'
import { CLOUD_REF } from '#byos'
import { UNAVAILABLE_SCREEN, previewResponse, screenFiles, welcomeScreen } from '../../utils/byos/byos'
import { readConfig, resolveItem } from '../../utils/byos/config'
import { findDevice } from '../../utils/byos/devices'

/**
 * The image a device would get for something saved: `?ref=` is a playlist ref, `welcome` or `unavailable`.
 * `&device=` is the device it is for: `cloud` needs one, and `welcome` names it.
 */
export default defineHandler(async (event) => {
  const { ref = '', device: id = '' } = getQuery(event) as Record<string, string | undefined>
  const device = await findDevice(id)

  if (ref === CLOUD_REF) {
    // without `advance`, looking at the preview does not move the playlist of trmnl.com
    const cloud = device?.cloudKey ? await fetchTrmnlCloudScreen(device.cloudKey).catch(() => null) : null
    if (!cloud) throw createError({ status: 404, message: 'Nothing to show from trmnl.com' })
    return new Response(null, { status: 302, headers: { 'cache-control': 'no-store', 'location': cloud.url } })
  }
  if (ref === 'welcome') return previewResponse(event, welcomeScreen(event, device?.name || device?.status?.friendlyId, device?.pending))
  if (ref === 'unavailable') return previewResponse(event, UNAVAILABLE_SCREEN)

  if (!resolveItem(await readConfig(screenFiles()), ref)) throw createError({ status: 404, message: 'Unknown screen' })
  return previewResponse(event, { screen: 'byos', props: { item: ref } })
})
