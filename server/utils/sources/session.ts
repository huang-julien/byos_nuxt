import type { Connection } from '#byos'

/** What a login answers: whatever the calls need, and how long it can be used. */
interface NewSession<S> { session: S, seconds: number }

/** One login of a connection, with when it stops being used, in ms. */
interface Kept { session: unknown, until: number }
interface Entry {
  kept?: Kept
  failed?: { error: unknown, until: number }
  pending?: Promise<Kept>
}

const MAX_SESSIONS = 100
/** How long a login that failed is not tried again, so that a wrong password does not lock the account. */
const FAILED_LOGIN_TTL = 30 * 1000

/** To throw when a server no longer takes the session: `withSession()` logs in again, once. */
export class SessionExpired extends Error {
  override name = 'SessionExpired'
}

/**
 * Runs `use` with a session of the connection, and logs in first when there is none. Calls at the same time share one
 * login, and one that failed is not tried again for 30 seconds, or until the connection is changed.
 */
export async function withSession<S, T>(
  connection: Connection,
  login: (connection: Connection) => Promise<NewSession<S>>,
  use: (session: S, connection: Connection) => Promise<T>,
): Promise<T> {
  const entry = entryOf(connection.key)
  const logIn = () => login(connection)
  const kept = await sessionOf(entry, logIn)
  try {
    return await use(kept.session as S, connection)
  }
  catch (error) {
    if (!isExpired(error)) throw error
  }
  // another call can already have a newer one
  if (entry.kept === kept) entry.kept = undefined
  return use((await sessionOf(entry, logIn)).session as S, connection)
}

const entries = new Map<string, Entry>()

function entryOf(key: string): Entry {
  const entry = entries.get(key) || {}
  if (!entries.has(key)) dropOlder(key)
  // the entries are kept from the least to the most recently used
  entries.delete(key)
  entries.set(key, entry)
  if (entries.size > MAX_SESSIONS) {
    // without one that is logging in, or the next call would log in too
    const oldest = [...entries].find(([other, { pending }]) => other !== key && !pending)
    if (oldest) entries.delete(oldest[0])
  }
  return entry
}

// the sessions of the connection as it was before it changed
function dropOlder(key: string) {
  const { id, revision } = partsOf(key)
  for (const other of entries.keys()) {
    const parts = partsOf(other)
    if (parts.id === id && parts.revision < revision) entries.delete(other)
  }
}

function partsOf(key: string) {
  const end = key.lastIndexOf(':')
  return { id: key.slice(0, end), revision: Number(key.slice(end + 1)) }
}

async function sessionOf(entry: Entry, login: () => Promise<NewSession<unknown>>): Promise<Kept> {
  const now = Date.now()
  if (entry.kept && now < entry.kept.until) return entry.kept
  if (entry.failed && now < entry.failed.until) throw entry.failed.error
  entry.pending ??= logInto(entry, login)
  return entry.pending
}

async function logInto(entry: Entry, login: () => Promise<NewSession<unknown>>): Promise<Kept> {
  try {
    // not called at once: it can throw before `pending` is set, which would then keep that error
    const { session, seconds } = await Promise.resolve().then(login)
    entry.kept = { session, until: Date.now() + seconds * 1000 }
    entry.failed = undefined
    return entry.kept
  }
  catch (error) {
    entry.failed = { error, until: Date.now() + FAILED_LOGIN_TTL }
    throw error
  }
  finally {
    entry.pending = undefined
  }
}

// by its name too: a screen that imports this file by its path has a class of its own
function isExpired(error: unknown) {
  return error instanceof SessionExpired || (error as { name?: unknown } | undefined)?.name === 'SessionExpired'
}
