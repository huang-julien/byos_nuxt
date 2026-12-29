// Starts the built server. Without NUXT_APP_SECRET in the environment, it creates one on the first start
// and keeps it in the data directory: image URLs and logins depend on it, so it has to stay the same.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

/** @param {string} file */
function savedSecret(file) {
  try {
    const secret = readFileSync(file, 'utf8').trim()
    // anything shorter is a write that was cut off
    if (secret.length >= 32) return secret
  }
  catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') throw error
  }
  const secret = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(`${file}.tmp`, secret, { mode: 0o600 })
  renameSync(`${file}.tmp`, file)
  console.log(`[start] NUXT_APP_SECRET is not set: created one in ${file}`)
  return secret
}

// the files of the data directory hold the keys of the devices: for this user only
process.umask(0o077)

const dataDir = process.env.NUXT_DATA_DIR || '.data'
process.env.NUXT_APP_SECRET ||= savedSecret(join(resolve(dataDir), 'app-secret'))

// from the current directory, as the data: an app that extends this one starts its own build with this file
await import(pathToFileURL(resolve('.output/server/index.mjs')).href)
