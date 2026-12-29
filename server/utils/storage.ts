import { useRuntimeConfig } from 'nuxt/server'
import { createStorage } from 'unstorage'
import type { Storage } from 'unstorage'
import fsLite from 'unstorage/drivers/fs-lite'

/** Where the dashboard saves everything. Change the driver here: see "Storage" in the README. */
export function byosStorage(): Storage {
  // `||`: `NUXT_DATA_DIR` can be set and empty, which `start.mjs` reads as `.data` too
  storage ??= createStorage({
    driver: fsLite({ base: useRuntimeConfig().dataDir || '.data', atomic: true }),
  })
  return storage
}

let storage: Storage | undefined
