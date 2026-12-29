import { createError, defineHandler, readBody } from 'nuxt/server'
import { screenFiles } from '../../utils/byos/byos'
import { configProblem, dashboardConfig, writeConfig } from '../../utils/byos/config'

export default defineHandler(async (event) => {
  const body = await readBody(event)
  const invalid = configProblem(body)
  if (invalid) throw createError({ status: 400, message: invalid })

  const { saved, problem, config } = await writeConfig(screenFiles(), body)
  if (problem) throw createError({ status: 400, message: problem })
  if (!saved) return Response.json({ message: 'The config was changed since it was loaded', config: dashboardConfig(config) }, { status: 409 })
  return dashboardConfig(config)
})
