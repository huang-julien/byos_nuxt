import { createError, defineHandler, getQuery, readBody } from 'nuxt/server'
import { previewResponse, screenFiles } from '../../utils/byos/byos'
import { fillSecrets, readConfig, sanitizeConfig, screenProps, screenSettings, screenType } from '../../utils/byos/config'

/**
 * The image of the screen `?type=` with the settings of the body, which are not saved.
 * `&id=` is the saved screen they are for: its passwords are used where the body has none. Connections are the saved ones.
 */
export default defineHandler(async (event) => {
  const { type, id } = getQuery(event) as { type?: string, id?: string }
  const files = screenFiles()
  if (!type || !files.includes(type)) throw createError({ status: 404, message: 'Unknown screen' })
  const body = await readBody(event)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw createError({ status: 400, message: 'The settings have to be a JSON object' })
  }
  const form = screenType(type)
  // nothing saved is needed otherwise: a blocked config does not stop the preview
  const config = id || form?.fields.some(field => field.type === 'connection') ? await readConfig(files) : sanitizeConfig({}, files)
  const saved = id ? config.screens.find(screen => screen.id === id) : undefined
  const { settings, problem } = fillSecrets(type, body, saved)
  if (problem) throw createError({ status: 400, message: problem })
  return previewResponse(event, { screen: 'byos', props: { draft: { type, settings: screenProps(config, type, screenSettings(form, settings)) } } })
})
