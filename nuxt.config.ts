import { fileURLToPath } from 'node:url'

export default defineNuxtConfig({
  modules: ['@nuxt/ui', 'nuxt-auth-utils', 'nuxt-trmnl'],
  devtools: { enabled: true },

  runtimeConfig: {
    adminPassword: '',
    // a login lasts 30 days
    session: { maxAge: 60 * 60 * 24 * 30 },
    // read the address of a client from `X-Forwarded-For`: only behind a proxy that writes it
    trustedProxy: false,
    // let feeds and other sources be fetched from the local network
    allowPrivateUrls: false,
    // where the dashboard saves everything, unless `server/utils/storage.ts` has another driver
    dataDir: '.data',
    // what the dashboard can add, listed by `modules/byos.ts`: restart the dev server after adding a file to `screens/`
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

  // a build without internet access falls back to the fonts of the system
  fonts: { throwOnError: false },

  vite: {
    server: {
      fs: {
        // this replaces the list of Vite: all of it, then the data directory and its keys
        deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**', '**/.data/**'],
      },
    },
  },

  trmnl: {
    // seconds a screen stays, until the dashboard says otherwise
    refreshRate: 300,
  },
})
