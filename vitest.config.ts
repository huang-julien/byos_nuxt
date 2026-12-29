import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  // what Nuxt replaces when it builds: a test sets it with `vi.stubGlobal('isDev', true)`
  oxc: { define: { 'import.meta.dev': 'globalThis.isDev' } },
  resolve: {
    alias: {
      '#byos': file('./shared/byos.ts'),
      'nuxt/internal/server-app-config': file('./test/stubs/app-config.ts'),
      '#trmnl/server': file('./node_modules/nuxt-trmnl/dist/runtime/server/index.js'),
      '#trmnl/screens': file('./test/stubs/trmnl.ts'),
      '#trmnl/assets': file('./test/stubs/trmnl.ts'),
    },
  },
  // lets a test give them a runtime config
  test: { setupFiles: ['./test/stubs/storage.ts'], server: { deps: { inline: [/nuxt-nightly/, /nuxt-auth-utils/, /nuxt-trmnl/] } } },
})
