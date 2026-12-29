import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  // what Nuxt replaces when it builds: a test sets it with `vi.stubGlobal('isDev', true)`
  oxc: { define: { 'import.meta.dev': 'globalThis.isDev' } },
  resolve: {
    alias: {
      '#shared': file('./shared'),
      './storage': file('./test/stubs/storage.ts'),
      '#trmnl/server': file('./node_modules/nuxt-trmnl/dist/runtime/server/index.js'),
      '#trmnl/screens': file('./test/stubs/trmnl.ts'),
      '#trmnl/assets': file('./test/stubs/trmnl.ts'),
    },
  },
  // lets a test give them a runtime config
  test: { server: { deps: { inline: [/nuxt-nightly/, /nuxt-auth-utils/, /nuxt-trmnl/] } } },
})
