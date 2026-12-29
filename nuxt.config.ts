import { readdirSync } from 'node:fs'

// Files of `screens/` that are not offered in the dashboard: `byos` draws what the dashboard saved.
const INTERNAL_SCREENS = ['byos', 'welcome']

export default defineNuxtConfig({
  modules: ['@nuxt/ui', 'nuxt-auth-utils', 'nuxt-trmnl'],
  // the design system, and hints about the pages in the dev tools: a production build does not load them
  $development: { modules: ['@nuxtjs/storybook', '@nuxt/hints', '@nuxt/a11y'] },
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
    // what the dashboard can add: restart the dev server after adding a file to `screens/`
    screens: readdirSync(new URL('./screens', import.meta.url))
      .filter(file => file.endsWith('.vue'))
      .map(file => file.slice(0, -4))
      .filter(name => !INTERNAL_SCREENS.includes(name)),
  },
  compatibilityDate: '2026-01-01',

  auth: {
    // the plugin of the module would fetch the session each time a screen is rendered for a device, and nothing
    // reads it: the guard sends whoever is not logged in to `/login`
    loadStrategy: 'none',
  },

  icon: {
    // the dashboard works without internet access: its icons are in the scripts, and so are those of the stories
    serverBundle: 'local',
    clientBundle: { scan: { globInclude: ['app/**/*.{vue,ts}', 'shared/**/*.ts', 'stories/**/*.{vue,ts}'], globExclude: ['node_modules'] } },
  },

  // a build without internet access falls back to the fonts of the system
  fonts: { throwOnError: false },

  typescript: {
    // the stories are type-checked with the app
    tsConfig: { include: ['../stories/**/*', '../.storybook/**/*'] },
  },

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
