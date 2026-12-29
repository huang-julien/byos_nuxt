import { createError, defineHandler, readBody } from 'nuxt/server'
import { screenFiles } from '../../utils/byos'
import { configProblem, writeConfig } from '../../utils/config'

export default defineHandler(async (event) => {
  const body = await readBody(event)
  const problem = configProblem(body)
  if (problem) throw createError({ status: 400, message: problem })

  const { saved, config } = await writeConfig(screenFiles(), body)
  if (!saved) return Response.json({ message: 'The config was changed since it was loaded', config }, { status: 409 })
  return config
})
