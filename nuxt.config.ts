import { fileURLToPath } from 'node:url'

export default defineNuxtConfig({
  modules: ['@nuxt/ui', 'nuxt-auth-utils', 'nuxt-trmnl'],
  devtools: { enabled: true },

  runtimeConfig: {
    adminPassword: '',
    session: { maxAge: 60 * 60 * 24 * 30 },
    // only behind a proxy that writes `X-Forwarded-For`: a client can forge its address otherwise
    trustedProxy: false,
    allowPrivateUrls: false,
    dataDir: '.data',
    screens: [] as string[],
  },

  alias: { '#byos': fileURLToPath(new URL('./shared/byos.ts', import.meta.url)) },
  compatibilityDate: '2026-01-01',

  auth: {
    loadStrategy: 'none',
  },

  icon: {
    serverBundle: 'local',
    clientBundle: { scan: { globInclude: ['app/**/*.{vue,ts}', 'shared/**/*.ts', 'stories/**/*.{vue,ts}'], globExclude: ['node_modules'] } },
  },

  fonts: { throwOnError: false },

  vite: {
    server: {
      fs: {
        // this replaces the list of Vite: keep all of it, then the data directory and its keys
        deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**', '**/.data/**'],
      },
    },
  },

  trmnl: {
    refreshRate: 300,
  },
})
