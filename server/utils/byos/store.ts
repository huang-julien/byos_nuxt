import type { StoreNotice } from '#byos'
import { importReady } from '../importing/importing'

// Everything is kept as small JSON values in the storage of `byosStorage()`, read on each use. That one is
// auto-imported: an app that extends this one can have a `server/utils/storage.ts` of its own.
// Each exported call waits for the import of existing data, which writes to the storage itself.
// A screen has to reach this module through an auto-import: an explicit import gives it a copy with queues of its own.

/** Saves a value, and keeps the previous one as `<name>.json.bak`. */
type Save<T> = (value: T) => Promise<void>

/** A damaged file without a usable backup: it is refused until the admin restores it or starts it over. */
export class BlockedFileError extends Error {}

// the time in ms, as `setAside()` writes it
const CORRUPT_KEY = /^([^:]+)\.json\.corrupt-(\d{13})$/

/**
 * Reads a file of the storage, or answers `fallback` when there is none yet.
 * A damaged file is replaced by its backup. Without a usable one it is set aside, and each call throws until the admin acts.
 */
export async function readStore<T extends object>(name: string, fallback: T): Promise<T> {
  await importReady()
  return inTurn(name, async () => (await load(name, fallback)).value)
}

/** Replaces a file of the storage, whatever it holds. */
export async function writeStore(name: string, value: object) {
  await importReady()
  return inTurn(name, async () => save(name, value, await getText(`${name}.json`)))
}

/**
 * Reads a file like `readStore()`, and lets `change` save it before anything else can read or write it.
 * `change` cannot use the same file in another way: that call would wait for this one, forever.
 */
export async function changeStore<T extends object, R>(name: string, fallback: T, change: (value: T, save: Save<T>) => R | Promise<R>): Promise<R> {
  await importReady()
  return inTurn(name, async () => {
    const { value, content } = await load(name, fallback)
    return change(value, next => save(name, next, content))
  })
}

/** What `read` answers, or `placeholder` when the file it needs is blocked. */
export async function unlessBlocked<T>(read: () => Promise<T>, placeholder: T): Promise<T> {
  try {
    return await read()
  }
  catch (error) {
    if (error instanceof BlockedFileError) return placeholder
    throw error
  }
}

/** The files that are blocked, and those that were restored from their backup since the admin last dismissed them. */
export async function listNotices(): Promise<StoreNotice[]> {
  await importReady()
  const [blocked, restored] = await Promise.all([blockedFiles(), inTurn('notices', readRestored)])
  return [
    ...[...blocked].map(([file, at]) => ({ file, restored: false, at: new Date(at).toISOString() })),
    ...restored.filter(({ file }) => !blocked.has(file)),
  ]
}

/** Forgets the restored files. A blocked one stays listed for as long as it is blocked. */
export async function dismissNotices() {
  await importReady()
  return inTurn('notices', () => byosStorage().removeItem('notices.json'))
}

/** Starts a blocked file empty. What was set aside is kept. Answers `false` when the file is not blocked. */
export async function startOver(name: string) {
  await importReady()
  return inTurn(name, async () => {
    if (!(await blockedFiles()).has(name)) return false
    await save(name, {}, null)
    return true
  })
}

// the last call for each file, which the next one waits for
const queues = new Map<string, Promise<unknown>>()

function inTurn<T>(name: string, run: () => Promise<T>): Promise<T> {
  const turn = (queues.get(name) ?? Promise.resolve()).then(run, run)
  queues.set(name, turn)
  return turn
}

// as text: read any other way, damaged JSON looks like a value, and some errors of a driver too
async function getText(key: string) {
  try {
    return await byosStorage().getItem(key, { type: 'text' })
  }
  catch (error) {
    throw new Error(`${key} cannot be read`, { cause: error })
  }
}

async function load<T extends object>(name: string, fallback: T): Promise<{ value: T, content: string | null }> {
  const key = `${name}.json`
  const content = await getText(key)
  if (content === null) {
    if ((await blockedFiles()).has(name)) throw new BlockedFileError(`${key} was damaged: restore it, or start it over in the dashboard`)
    return { value: fallback, content }
  }
  const value = parseObject(content)
  if (value) return { value: value as T, content }

  // an error stops here: a backup that cannot be read now is not a missing one
  const backup = await getText(`${key}.bak`)
  const restored = parseObject(backup)
  if (!restored) {
    await setAside(key, content, backup)
    console.error(`[byos] ${key} is damaged and has no usable backup: it was set aside, and waits for the admin`)
    throw new BlockedFileError(`${key} is damaged`)
  }
  await restore(key, content, backup!)
  console.error(`[byos] ${key} was damaged: its backup was restored`)
  await noteRestored(name)
  return { value: restored as T, content: backup }
}

async function save(name: string, value: object, previous: string | null) {
  const key = `${name}.json`
  if (previous !== null) await byosStorage().setItem(`${key}.bak`, previous)
  await byosStorage().setItem(key, JSON.stringify(value, null, 2))
}

function parseObject(content: string | null): object | undefined {
  try {
    const value: unknown = JSON.parse(content ?? '')
    return value && typeof value === 'object' && !Array.isArray(value) ? value : undefined
  }
  catch {
    return undefined
  }
}

async function restore(key: string, content: string, backup: string) {
  const aside = `${key}.corrupt-${Date.now()}`
  try {
    await byosStorage().setItem(aside, content)
    await byosStorage().setItem(key, backup)
  }
  catch (error) {
    await dropCopy(aside)
    throw new Error(`${key} is damaged, and its backup could not be restored`, { cause: error })
  }
}

async function setAside(key: string, content: string, backup: string | null) {
  const aside = `${key}.corrupt-${Date.now()}`
  try {
    await byosStorage().setItem(aside, content)
    await byosStorage().removeItem(key)
    // the file driver does not say when it cannot remove a file
    if (await byosStorage().hasItem(key)) {
      await dropCopy(aside)
      throw new Error(`${key} is still there`)
    }
  }
  catch (error) {
    // the copy is kept: it can be the only one left
    throw new Error(`${key} is damaged, and could not be set aside`, { cause: error })
  }
  if (backup === null) return
  try {
    await byosStorage().setItem(`${aside}.bak`, backup)
    await byosStorage().removeItem(`${key}.bak`)
  }
  catch (error) {
    console.error(`[byos] ${key}.bak could not be set aside:`, error)
  }
}

// the next call tries again, and would add another copy each time
async function dropCopy(aside: string) {
  await byosStorage().removeItem(aside).catch(() => {})
}

// set aside, and not replaced since: with the time of the last one, in ms
async function blockedFiles() {
  const blocked = new Map<string, number>()
  const keys = await byosStorage().getKeys()
  for (const key of keys) {
    const [, name, at] = CORRUPT_KEY.exec(key) || []
    if (name && !keys.includes(`${name}.json`)) blocked.set(name, Math.max(Number(at), blocked.get(name) ?? 0))
  }
  return blocked
}

// not with `readStore()`: a damaged list of notices is an empty one, and never stops a call
async function readRestored(): Promise<StoreNotice[]> {
  try {
    const { restored } = JSON.parse(await getText('notices.json') ?? '{"restored":[]}') as { restored: Array<{ file: unknown, at: unknown }> }
    return restored.flatMap(({ file, at }) => (typeof file === 'string' && typeof at === 'string' ? [{ file, restored: true, at }] : []))
  }
  catch {
    return []
  }
}

async function noteRestored(name: string) {
  try {
    await inTurn('notices', async () => {
      const others = (await readRestored()).filter(({ file }) => file !== name).map(({ file, at }) => ({ file, at }))
      const restored = [...others, { file: name, at: new Date().toISOString() }]
      await byosStorage().setItem('notices.json', JSON.stringify({ restored }, null, 2))
    })
  }
  catch (error) {
    console.error('[byos] The notice of a restored file cannot be saved:', error)
  }
}
