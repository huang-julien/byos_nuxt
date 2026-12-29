import { createError, defineHandler, getQuery, readBody } from 'nuxt/server'
import { previewResponse, screenFiles } from '../../utils/byos'
import { screenSettings, screenType } from '../../utils/config'

/** The image of the screen `?type=` with the settings of the body, which are not saved. */
export default defineHandler(async (event) => {
  const { type } = getQuery(event) as { type?: string }
  if (!type || !screenFiles().includes(type)) throw createError({ status: 404, message: 'Unknown screen' })
  const settings = await readBody(event)
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw createError({ status: 400, message: 'The settings have to be a JSON object' })
  }
  return previewResponse(event, { screen: type, props: screenSettings(screenType(type), settings) })
})
