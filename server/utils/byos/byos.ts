import { createError, getRequestURL, useRuntimeConfig } from 'nuxt/server'
import type { RequestEvent } from 'nuxt/server'
import { renderTrmnlScreen } from '#trmnl/server'
import { readConfig, resolveItem, screenForm } from './config'

interface DeviceScreen { screen: string, props: Record<string, unknown> }

/** What a device gets when its playlist has entries and none of them can be shown. */
export const UNAVAILABLE_SCREEN: DeviceScreen = {
  screen: 'note',
  props: {
    title: 'Source unavailable',
    text: 'The screens of this playlist\ncannot be shown right now.\nThis device will try again.',
    align: 'center',
  },
}

/** The files of `screens/` the dashboard can use. */
export const screenFiles = () => (useRuntimeConfig().screens as string[]).filter(name => screenForm(name) !== false)

/** What a playlist ref draws now, for the `byos` screen. */
export const resolveByosItem = async (ref: string) => resolveItem(await readConfig(screenFiles()), ref)

/** What a device gets while its playlist is empty, or while it waits to be accepted (`pending`). */
export function welcomeScreen(event: RequestEvent, name?: string, pending = false): DeviceScreen {
  return { screen: 'welcome', props: { name, pending, url: getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin } }
}

/** The image of a screen, for the dashboard. */
export async function previewResponse(event: RequestEvent, { screen, props }: DeviceScreen) {
  const image = await renderTrmnlScreen(screen, { event, props, depth: 2 }).catch((error: unknown) => {
    throw createError({ status: 500, message: error instanceof Error ? error.message : 'The screen failed to render' })
  })
  if (!image) throw createError({ status: 404, message: 'Unknown screen' })
  return new Response(image.data, { headers: { 'cache-control': 'no-store', 'content-type': image.contentType } })
}
