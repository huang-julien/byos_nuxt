import { existsSync, readdirSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineNuxtModule } from 'nuxt/kit'
import type { Nuxt } from 'nuxt/schema'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
// Files of `screens/` that are not offered in the dashboard: `byos` draws what the dashboard saved.
const INTERNAL_SCREENS = ['byos', 'welcome', 'error']

export default defineNuxtModule({
  meta: { name: 'byos' },
  // the design system, and hints about the pages in the dev tools: neither for a build, nor for an app that extends this one
  moduleDependencies: (nuxt): Record<string, object> =>
    nuxt.options.dev && isRootProject(nuxt) ? { '@nuxtjs/storybook': {}, '@nuxt/hints': {}, '@nuxt/a11y': {} } : {},
  setup(_options, nuxt) {
    nuxt.options.runtimeConfig.screens = screenNames(nuxt).filter(name => !INTERNAL_SCREENS.includes(name))
    if (!isRootProject(nuxt)) return
    // the stories are type-checked with the app
    const { tsConfig } = nuxt.options.typescript
    tsConfig.include = [...tsConfig.include || [], '../stories/**/*', '../.storybook/**/*']
  },
})

const isRootProject = (nuxt: Nuxt) => relative(ROOT, nuxt.options.rootDir) === ''

/** The screens nuxt-trmnl builds, by its rule: those of the app and of each layer, in `trmnl.dir`. */
function screenNames({ options }: Nuxt) {
  const appDir = (options.trmnl && options.trmnl.dir) || 'screens'
  const files = options._layers.flatMap(({ config }) => {
    const own = config.rootDir !== options.rootDir && config.trmnl && config.trmnl.dir
    const dir = resolve(config.rootDir, own || appDir)
    return existsSync(dir) ? readdirSync(dir) : []
  })
  return [...new Set(files.filter(file => file.endsWith('.vue')).map(file => file.slice(0, -4)))]
}
