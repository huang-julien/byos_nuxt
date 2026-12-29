import { NuxtError } from 'nuxt/server'
import type { ByosImportResult, ImportStatus } from '#byos'
import { screenFiles } from '../byos/byos'
import { CONFIG_VERSION } from '../byos/config'
import { isDeviceId } from '../byos/devices'
import { checkImport } from './import-check'

/** All that is left to write, kept in the storage until it is: a server that stops in the middle goes on from it. */
interface Plan {
  id: string
  state: 'done' | 'skipped'
  /** Texts of the earlier app: next to the files that replace them, or back in their place when the import is skipped. */
  copies: Array<[key: string, text: string]>
  removed: string[]
  /** In the order they are written. */
  files: Array<[name: string, value: object]>
  warnings: string[]
}

const MARKER = 'import.json'
// a skip has its own: the plan of the import stays whole until the skip is over
const STAGED = { done: 'import-staged.json', skipped: 'import-skip.json' }
const DEVICES = 'devices.json'
/** After the key of a file that was there before the import. */
const BEFORE = '.before-import'
const CONFIG_KEY = /^config\.json(?:$|\.bak$|\.corrupt-)/
const DEVICES_COPY = /^devices\.json\.(?:bak|corrupt-[^.]+(?:\.bak)?)$/
const MAX_MESSAGE_LENGTH = 500
const READ_SECONDS = 60

/** The import did not work, so nothing is read or saved. It says no more: devices get it too. */
export class ImportFailedError extends NuxtError {
  constructor() {
    super({ status: 503, message: 'The existing data could not be imported. The dashboard says why.' })
  }
}

/**
 * Waits for the import of existing data, which the first call starts. Throws an `ImportFailedError`, a 503 for a route,
 * for as long as it has failed.
 */
export async function importReady() {
  if ((await importStatus()).state === 'failed') throw new ImportFailedError()
}

/** How the import went, once it is over. An error of the storage before it starts is thrown, and the next call tries again. */
export async function importStatus(): Promise<ImportStatus> {
  return status ?? run(importData)
}

/** Runs an import that failed once more. Another one is left as it is. */
export async function retryImport(): Promise<ImportStatus> {
  const current = await importStatus()
  return current.state === 'failed' ? run(importData) : current
}

/** Gives up an import that failed, and starts empty. Answers `undefined` when there is none. */
export async function skipImport(): Promise<ImportStatus | undefined> {
  await importStatus()
  // a retry that is under way can still work
  while (running) await running.catch(() => {})
  return status?.state === 'failed' ? run(skipData) : undefined
}

/** Forgets what the import warned about. */
export async function dismissImportWarnings() {
  const { state, warnings } = await importStatus()
  if (state !== 'done' || !warnings.length) return
  const marker = parse(await textOf(MARKER)) || { id: byosImport.id, state, at: new Date().toISOString() }
  await write(MARKER, { ...marker, warnings: [] })
  status = { state, warnings: [] }
}

let status: ImportStatus | undefined
let running: Promise<ImportStatus> | undefined

// one at a time, whoever asks
function run(task: () => Promise<ImportStatus>): Promise<ImportStatus> {
  running ??= task().then(result => (status = result)).finally(() => (running = undefined))
  return running
}

async function importData(): Promise<ImportStatus> {
  const marker = await textOf(MARKER)
  if (marker !== null) {
    // it was cut off while it was written, which is after all the rest
    const staged = parse(marker) ? undefined : await readStaged('skipped') || await readStaged('done')
    if (staged) return finish({ ...staged, copies: [], removed: [], files: [] })
    await dropStaged()
    const { state, warnings } = parse(marker) || {}
    return { state: state === 'skipped' ? 'skipped' : 'done', warnings: Array.isArray(warnings) ? warnings.map(String) : [] }
  }

  const staged = await readStaged('skipped') || await readStaged('done')
  if (staged) return finish(staged)
  const keys = await byosStorage().getKeys()
  if (keys.some(key => CONFIG_KEY.test(key))) return { state: 'none', warnings: [] }
  const devices = await textOf(DEVICES)
  const others: Array<[key: string, text: string]> = []
  for (const key of keys.filter(key => DEVICES_COPY.test(key))) others.push([key, await textOf(key) ?? ''])
  const own = devices !== null && isOurs(devices) ? DEVICES : others.find(([, text]) => !isJson(text) || isOurs(text))?.[0]

  let checked: Required<ByosImportResult>
  try {
    const result = await inTime(byosImport.read(byosStorage()))
    if (!result) return { state: 'none', warnings: [] }
    if (own) throw new Error(`${own} ${own === DEVICES ? 'already holds' : 'can hold'} devices that were paired with this server`)
    checked = checkImport(result, screenFiles())
  }
  catch (error) {
    return failed(reasonOf(error))
  }
  return finish(await planOf(checked, devices, others), true)
}

async function skipData(): Promise<ImportStatus> {
  const skipped = await readStaged('skipped')
  if (skipped) return finish(skipped)
  const skip = { id: byosImport.id, state: 'skipped' as const, files: [], warnings: [] }

  const staged = await readStaged('done')
  if (staged) {
    // nothing else was saved since it failed: what was there comes back, and the rest is of the import
    const originals = staged.copies.filter(([key]) => key !== DEVICES + BEFORE)
    const kept = originals.map(([key]) => key.slice(0, -BEFORE.length))
    return finish({
      ...skip,
      copies: [...staged.copies.filter(([key]) => key === DEVICES + BEFORE), ...originals.map(([, text], index): [string, string] => [kept[index]!, text])],
      removed: [...originals.map(([key]) => key), ...staged.files.map(([name]) => `${name}.json`).filter(key => !kept.includes(key))],
    }, true)
  }

  const devices = await textOf(DEVICES)
  // a damaged one of this server is not of the earlier app: its backup takes its place later
  const isForeign = devices !== null && !isEmpty(devices) && !isOurs(devices) && !(!parse(devices) && isOurs(await textOf(`${DEVICES}.bak`) || ''))
  return finish({ ...skip, copies: isForeign ? [[DEVICES + BEFORE, devices]] : [], removed: isForeign ? [DEVICES] : [] }, true)
}

async function planOf(checked: Required<ByosImportResult>, devices: string | null, others: Plan['copies']): Promise<Plan> {
  const copies: Plan['copies'] = devices === null || isEmpty(devices) ? [] : [[DEVICES + BEFORE, devices]]
  // moved: a backup of the earlier app would take the place of a damaged file later
  for (const [key, text] of others) copies.push([key + BEFORE, text])
  for (const name of Object.keys(checked.stores)) {
    const text = await textOf(`${name}.json`)
    if (text !== null) copies.push([`${name}.json${BEFORE}`, text])
  }
  return {
    id: byosImport.id,
    state: 'done',
    copies,
    removed: others.map(([key]) => key),
    // the config last: with it, the import has happened
    files: [
      ['devices', checked.devices],
      ...Object.entries(checked.stores),
      ['config', { ...checked.config, version: CONFIG_VERSION }],
    ],
    warnings: checked.warnings,
  }
}

// each step can be done again: after a stop or an error, all of them are
async function finish(plan: Plan, isNew = false): Promise<ImportStatus> {
  try {
    if (isNew) await write(STAGED[plan.state], plan)
    for (const [key, text] of plan.copies) await write(key, text)
    for (const key of plan.removed) await remove(key)
    for (const [name, value] of plan.files) await write(`${name}.json`, value)
    await write(MARKER, { id: plan.id, state: plan.state, at: new Date().toISOString(), warnings: plan.warnings })
  }
  catch (error) {
    return failed((error as Error).message)
  }
  await dropStaged()
  return { state: plan.state, warnings: plan.warnings }
}

function failed(reason: string): ImportStatus {
  const error = reason.slice(0, MAX_MESSAGE_LENGTH) || 'Unknown error'
  console.error(`[byos] The existing data could not be imported: ${error}`)
  return { state: 'failed', error, warnings: [] }
}

/** What the app says itself is shown. The message of any other error can repeat the data, as that of `JSON.parse()` does. */
function reasonOf(error: unknown) {
  if (error instanceof SyntaxError) return 'The old data could not be read: it is not valid JSON'
  const name = error instanceof Error ? error.name : typeof error
  if (error instanceof Error && name === 'Error') return error.message
  return `The import failed with an internal error (${/^\w{1,40}$/.test(name) ? name : 'Error'})`
}

// an answer that comes later is ignored
async function inTime<T>(reading: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`The old data was not read in ${READ_SECONDS} seconds`)), READ_SECONDS * 1000)
  })
  try {
    return await Promise.race([reading, timeout])
  }
  finally {
    clearTimeout(timer)
  }
}

async function readStaged(state: Plan['state']): Promise<Plan | undefined> {
  const content = await textOf(STAGED[state])
  if (content === null) return
  const plan = parse(content)
  if (plan && isPlan(plan)) return plan
  // it is written first: when that was cut off, nothing else was written
  console.error(`[byos] ${STAGED[state]} is damaged, and is not used`)
  await dropStaged(state)
}

function isPlan(value: object): value is Plan {
  const { id, state, copies, removed, files, warnings } = value as Partial<Plan>
  return typeof id === 'string' && (state === 'done' || state === 'skipped')
    && Array.isArray(copies) && copies.every(copy => Array.isArray(copy) && copy.every(part => typeof part === 'string'))
    && Array.isArray(removed) && Array.isArray(warnings)
    && Array.isArray(files) && files.every(file => Array.isArray(file) && typeof file[0] === 'string' && isObject(file[1]))
}

// they hold secrets, and nothing needs them any more. The next start tries again
async function dropStaged(...states: Array<Plan['state']>) {
  for (const key of (states.length ? states : ['done', 'skipped'] as const).map(state => STAGED[state])) {
    try {
      if (await byosStorage().hasItem(key)) await remove(key)
    }
    catch (error) {
      console.error(`[byos] ${key} is not needed any more, and could not be removed:`, error)
    }
  }
}

function textOf(key: string) {
  return byosStorage().getItem(key, { type: 'text' })
}

const textFrom = (value: object) => JSON.stringify(value, null, 2)

// the error of a driver is not repeated: it can hold what was written
async function write(key: string, value: object | string) {
  try {
    await byosStorage().setItem(key, typeof value === 'string' ? value : textFrom(value))
  }
  catch (error) {
    throw new Error(`${key} could not be saved${codeOf(error)}`)
  }
}

async function remove(key: string) {
  try {
    await byosStorage().removeItem(key)
  }
  catch (error) {
    throw new Error(`${key} could not be removed${codeOf(error)}`)
  }
  // the file driver does not say when it cannot remove a file
  if (await byosStorage().hasItem(key)) throw new Error(`${key} could not be removed`)
}

function codeOf(error: unknown) {
  const code = (error as { code?: unknown } | undefined)?.code
  return typeof code === 'string' ? ` (${code})` : ''
}

function parse(content: string | null): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(content ?? '')
    return isObject(value) ? value : undefined
  }
  catch {
    return undefined
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isJson(content: string) {
  try {
    JSON.parse(content)
    return true
  }
  catch {
    return false
  }
}

function isEmpty(devices: string) {
  const value = parse(devices)
  return Boolean(value) && !Object.keys(value!).length
}

// one device with a key is enough: this server leaves others without one, until they are paired again
function isOurs(devices: string) {
  const entries = Object.entries(parse(devices) || {})
  return entries.every(([id]) => isDeviceId(id)) && entries.some(([, device]) => isObject(device) && typeof device.apiKey === 'string')
}
