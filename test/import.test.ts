import { H3 } from 'nitro/h3'
import type { Driver, Storage } from 'unstorage'
import memory from 'unstorage/drivers/memory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ByosImportResult, Config, State } from '#byos'
import { mountByos } from './stubs/storage'

const SECRET = 'hunter2-secret'
const ID = 'AA:BB:CC:DD:EE:01'
const OTHER = 'AA:BB:CC:DD:EE:02'
const AT = '2026-01-01T00:00:00.000Z'
const OLD_DEVICES = JSON.stringify([{ mac: ID, token: SECRET }])

const config = vi.hoisted(() => ({
  appSecret: 'a-secret-that-is-only-used-by-tests',
  app: { baseURL: '/' },
  screens: ['stats', 'note', 'free'],
  trmnl: { imagePath: '/trmnl/image', refreshRate: 300 },
}))
vi.mock('nuxt/internal/server-runtime-config', () => ({ useRuntimeConfig: () => config }))

const status = { friendlyId: 'ABC123', width: 800, height: 480, seen: AT }

/** What an app hands over. Each test gets its own to change. */
const source = () => ({
  config: {
    revision: 0,
    minutes: 10,
    screens: [
      { id: 's', type: 'stats', name: 'Visits', settings: { server: 'home', site: 'blog', days: 7, chart: true, unit: 'day' } },
      { id: 'n', type: 'note', name: 'Note', settings: { title: '', text: SECRET, align: 'left' } },
    ],
    mashups: [{ id: 'm', name: 'Both', layout: '1Lx1R', parts: ['s', ''] }],
    playlists: [{ id: 'p', name: 'Main', items: [{ id: 'i', ref: 'screen:s', minutes: 5 }, { id: 'j', ref: 'mashup:m', minutes: null }, { id: 'k', ref: 'cloud', minutes: null }] }],
    defaultPlaylist: 'p',
    connections: [{ id: 'home', type: 'umami', name: 'Home', revision: 1, settings: { url: 'http://umami.lan', password: SECRET } }],
  },
  devices: { [ID]: { name: 'Hall', playlist: 'p', apiKey: SECRET, cloudKey: SECRET, added: AT, status: { ...status } } },
  stores: { 'my-app': { token: SECRET } },
  warnings: ['A clock was left out'],
}) as unknown as ByosImportResult & { config: Config, stores: Record<string, object> }

let storage: Storage
let read: ReturnType<typeof vi.fn>
let logged: string[]
beforeEach(() => {
  storage = mountByos()
  read = vi.fn(async () => source())
  vi.stubGlobal('byosImport', { id: 'old-app', read })
  logged = []
  vi.spyOn(console, 'error').mockImplementation((...line) => void logged.push(line.map(String).join(' ')))
})
afterEach(() => {
  expect(logged.join()).not.toContain(SECRET)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** The server as after a start: its modules remember nothing, and the storage is the same. */
async function start() {
  vi.resetModules()
  const [store, importing, configs, devices] = await Promise.all([
    import('../server/utils/byos/store'),
    import('../server/utils/importing/importing'),
    import('../server/utils/byos/config'),
    import('../server/utils/byos/devices'),
  ])
  return { ...store, ...importing, ...configs, ...devices }
}
/** Its routes. */
async function startApp() {
  await start()
  const app = new H3()
  const load = async (path: string) => (await import(path)).default as never
  app.get('/api/setup', await load('../server/api/setup.get'))
  app.get('/api/display', await load('../server/api/display.get'))
  app.post('/api/log', await load('../server/api/log.post'))
  app.get('/api/admin/state', await load('../server/api/admin/state.get'))
  app.put('/api/admin/config', await load('../server/api/admin/config.put'))
  app.post('/api/admin/pairing', await load('../server/api/admin/pairing.post'))
  app.post('/api/admin/import/retry', await load('../server/api/admin/import/retry.post'))
  app.post('/api/admin/import/skip', await load('../server/api/admin/import/skip.post'))
  app.delete('/api/admin/import/warnings', await load('../server/api/admin/import/warnings.delete'))
  return async (method: string, path: string, body?: object) => {
    const headers = { 'content-type': 'application/json', 'id': ID, 'access-token': SECRET }
    const response = await app.fetch(new Request(`http://byos.local${path}`, { method, headers, body: body && JSON.stringify(body) }))
    const text = await response.text()
    return { status: response.status, text, json: text ? JSON.parse(text) : undefined }
  }
}

/** All the storage holds, but the time of the marker. */
async function contents(of = storage) {
  const keys = (await of.getKeys()).sort()
  const texts = await Promise.all(keys.map(async key => [key, await of.getItem(key, { type: 'text' })] as const))
  return Object.fromEntries(texts.map(([key, text]) => [key, text!.replace(/"at": "[^"]+"/, '"at": ""')]))
}
const marker = () => storage.getItem<{ id: string, state: string, warnings: string[] }>('import.json')

/** A storage whose write number `failing` does not work, nor any after it until `on` is `false`. */
function failingStorage(failing: number, cut = false) {
  const driver = memory()
  const broken = { on: true, writes: 0 }
  const guarded = <Args extends [string, ...unknown[]]>(run: (...args: Args) => unknown) => (...args: Args) => {
    if (broken.on && ++broken.writes >= failing) {
      // a server that stops can leave half of a file
      if (cut && broken.writes === failing && typeof args[1] === 'string') driver.setItem!(args[0], args[1].slice(0, args[1].length / 2), {})
      throw new Error(`cannot write ${SECRET}`)
    }
    return run(...args)
  }
  storage = mountByos({ ...driver, setItem: guarded(driver.setItem!), removeItem: guarded(driver.removeItem!) } as Driver)
  return broken
}

describe('the first use of a storage', () => {
  it('saves all the app hands over, once', async () => {
    const server = await start()
    const [first, second] = await Promise.all([server.readConfig(config.screens), server.readConfig(config.screens), server.readDevices(), server.listNotices()])
    expect(read).toHaveBeenCalledTimes(1)
    expect(first).toEqual(source().config)
    expect(second).toEqual(first)
    expect(await server.readDevices()).toEqual(source().devices)
    expect(await server.readStore('my-app', {})).toEqual({ token: SECRET })
    expect(Object.keys(await contents())).toEqual(['config.json', 'devices.json', 'import.json', 'my-app.json'])
    expect(await storage.getItem('config.json')).toMatchObject({ version: 1 })
    expect(await marker()).toEqual({ id: 'old-app', state: 'done', at: expect.stringMatching(/Z$/), warnings: ['A clock was left out'] })

    await server.writeConfig(config.screens, { ...first, minutes: 20 })
    const again = await start()
    expect(await again.readConfig(config.screens)).toMatchObject({ minutes: 20 })
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('ignores the version it is given', async () => {
    read.mockResolvedValue({ ...source(), config: { version: 7, ...source().config } })
    await (await start()).importReady()
    expect(await storage.getItem('config.json')).toMatchObject({ version: 1 })
  })

  it('starts empty when there is nothing to import, and leaves no trace', async () => {
    read.mockResolvedValue(null)
    const server = await start()
    expect(await server.readStore('config', { empty: true })).toEqual({ empty: true })
    expect(await server.importStatus()).toEqual({ state: 'none', warnings: [] })
    expect(await contents()).toEqual({})
  })

  it.each(['config.json', 'config.json.bak', 'config.json.corrupt-1700000000000'])('does not import over %s', async (key) => {
    await storage.setItem(key, '{"minutes":7}')
    const server = await start()
    expect(await server.importStatus()).toEqual({ state: 'none', warnings: [] })
    expect(read).not.toHaveBeenCalled()
    expect(await contents()).toEqual({ [key]: '{"minutes":7}' })
  })

  it('does not import again when the config is damaged later', async () => {
    await (await start()).importReady()
    await storage.setItem('config.json', '{')
    const server = await start()
    await expect(server.readConfig(config.screens)).rejects.toThrow(server.BlockedFileError)
    expect(await server.listNotices()).toMatchObject([{ file: 'config', restored: false }])
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('does not remember an error of the storage before the import', async () => {
    const driver = memory()
    let isDown = true
    mountByos({
      ...driver,
      getItem: (key, options) => {
        if (isDown) throw new Error('unreachable')
        return driver.getItem(key, options)
      },
    })
    const server = await start()
    await expect(server.readDevices()).rejects.toThrow('unreachable')
    isDown = false
    expect(Object.keys(await server.readDevices())).toEqual([ID])
  })

  it('keeps the devices of the earlier app aside', async () => {
    await storage.setItem('devices.json', OLD_DEVICES)
    const server = await start()
    expect(Object.keys(await server.readDevices())).toEqual([ID])
    expect((await contents())['devices.json.before-import']).toBe(OLD_DEVICES)
  })

  it('refuses to replace devices that were paired with this server', async () => {
    const paired = JSON.stringify({ [OTHER]: { name: '', playlist: null, apiKey: SECRET, added: AT }, [ID]: { name: 'No key', playlist: null, added: AT } })
    await storage.setItem('devices.json', paired)
    const server = await start()
    expect(await server.importStatus()).toMatchObject({ state: 'failed', error: expect.stringContaining('already holds devices') })
    expect(await contents()).toEqual({ 'devices.json': paired })
    // giving up keeps them
    expect(await server.skipImport()).toEqual({ state: 'skipped', warnings: [] })
    expect(Object.keys(await server.readDevices())).toEqual([OTHER, ID])
  })
})

describe('a stop in the middle', () => {
  // staged, the old devices, devices, my-app, config, the marker, and the staged one removed
  const WRITES = 7

  async function complete() {
    const before = storage
    const whole = mountByos()
    await whole.setItem('devices.json', OLD_DEVICES)
    await (await start()).importReady()
    storage = before
    return contents(whole)
  }

  it.each([false, true].flatMap(cut => Array.from({ length: WRITES }, (_, index) => ({ write: index + 1, cut }))))('at write $write is finished on the next start (cut file: $cut)', async ({ write, cut }) => {
    const expected = await complete()
    const broken = failingStorage(write, cut)
    broken.on = false
    await storage.setItem('devices.json', OLD_DEVICES)
    broken.on = true

    const first = await start()
    const isOver = write === WRITES
    expect((await first.importStatus()).state).toBe(isOver ? 'done' : 'failed')
    expect(broken.writes).toBeGreaterThanOrEqual(write)
    expect(await contents()).not.toEqual(expected)

    broken.on = false
    read.mockClear()
    // the staged result is all it needs from the second write on
    const isStaged = write > 1
    if (isStaged) read.mockRejectedValue(new Error('must not be read'))
    const second = await start()
    expect(Object.keys(await second.readDevices())).toEqual([ID])
    expect(await contents()).toEqual(expected)
    expect(read).toHaveBeenCalledTimes(isStaged ? 0 : 1)
  })

  it('makes seven writes', async () => {
    const counted = failingStorage(Infinity)
    counted.on = false
    await storage.setItem('devices.json', OLD_DEVICES)
    counted.on = true
    await (await start()).importReady()
    expect(counted.writes).toBe(WRITES)
  })

  it('is finished by a retry, without a restart', async () => {
    const broken = failingStorage(4)
    const server = await start()
    await expect(server.readDevices()).rejects.toThrow(server.ImportFailedError)
    expect((await server.importStatus()).error).toBe('config.json could not be saved')
    broken.on = false
    expect(await server.retryImport()).toMatchObject({ state: 'done' })
    expect(await server.readConfig(config.screens)).toEqual(source().config)
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('removes what is left of the staged result, and changes nothing else', async () => {
    await (await start()).importReady()
    await storage.setItem('config.json', '{"minutes":42}')
    await storage.setItem('import-staged.json', { id: 'old-app', state: 'done', copies: [], removed: [], files: [['config', { minutes: 1 }]], warnings: [] })
    expect(await (await start()).readStore('config', {})).toEqual({ minutes: 42 })
    expect(await storage.hasItem('import-staged.json')).toBe(false)
  })

  it('keeps a file that a store replaces', async () => {
    await storage.setItem('my-app.json', '{"old": 1}')
    const server = await start()
    expect(await server.readStore('my-app', {})).toEqual({ token: SECRET })
    expect((await contents())['my-app.json.before-import']).toBe('{"old": 1}')
  })

  /** A failed import: writes 1 to 8 are the staged result, two copies, devices, my-app, new, config and the marker. */
  async function failAt(write: number, cut: boolean) {
    read.mockImplementation(async () => ({ ...source(), stores: { 'my-app': { token: SECRET }, 'new': { a: 1 } } }))
    const broken = failingStorage(write, cut)
    broken.on = false
    await storage.setItem('devices.json', OLD_DEVICES)
    await storage.setItem('my-app.json', '{"old": 1}')
    broken.on = true
    const server = await start()
    expect((await server.importStatus()).state).toBe('failed')
    broken.on = false
    return { broken, server }
  }
  const SKIPPED = {
    'devices.json.before-import': OLD_DEVICES,
    'import.json': JSON.stringify({ id: 'old-app', state: 'skipped', at: '', warnings: [] }, null, 2),
    'my-app.json': '{"old": 1}',
  }

  it.each([false, true].flatMap(cut => [2, 3, 4, 5, 6, 7, 8].map(write => ({ write, cut }))))('at write $write can be skipped, and puts back what was there (cut file: $cut)', async ({ write, cut }) => {
    const { server } = await failAt(write, cut)
    // a marker that was cut off counts as one on the next start, not for the server that failed to write it
    expect(await server.skipImport()).toEqual({ state: 'skipped', warnings: [] })
    expect(await contents()).toEqual(SKIPPED)
  })

  it('does not lose the plan of the import when the skip is cut off too', async () => {
    const plan = async () => (await contents())['import-staged.json']
    for (let write = 1; write <= 8; write++) {
      const { broken, server } = await failAt(7, true)
      const staged = await plan()
      Object.assign(broken, { on: true, writes: 7 - write })
      expect((await server.skipImport())!.state, String(write)).toBe('failed')
      expect(await plan(), String(write)).toBe(staged)
      broken.on = false
      expect(await server.skipImport(), String(write)).toEqual({ state: 'skipped', warnings: [] })
      expect(await contents(), String(write)).toEqual(SKIPPED)
    }
  })
})

describe('an import that fails', () => {
  it.each([
    ['throws', () => Promise.reject(new Error('The export stops in the middle')), 'The export stops in the middle'],
    ['reads JSON that was cut off', async () => JSON.parse('{"screens": ['), 'The old data could not be read: it is not valid JSON'],
    ['reads something else than JSON', async () => JSON.parse(SECRET), 'The old data could not be read: it is not valid JSON'],
    ['has a bug', async () => { throw new TypeError(`${SECRET} is not a function`) }, 'The import failed with an internal error (TypeError)'],
    ['throws at once', () => { throw new RangeError(SECRET) }, 'The import failed with an internal error (RangeError)'],
    ['throws a text', () => Promise.reject(SECRET), 'The import failed with an internal error (string)'],
    ['answers half of it', async () => ({ ...source(), devices: undefined }), '`devices` has to be an object'],
  ])('because the app %s writes nothing, and works once it is fixed', async (_name, broken, message) => {
    await storage.setItem('devices.json', OLD_DEVICES)
    read.mockImplementation(broken)
    const server = await start()
    const calls = [() => server.readStore('config', {}), () => server.writeStore('config', {}), () => server.changeStore('devices', {}, () => {}), server.listNotices, server.dismissNotices, () => server.startOver('config')]
    for (const call of calls) await expect(call()).rejects.toMatchObject({ status: 503 })
    expect(await server.importStatus()).toEqual({ state: 'failed', error: expect.stringContaining(message), warnings: [] })
    expect(await contents()).toEqual({ 'devices.json': OLD_DEVICES })
    expect(logged).toHaveLength(1)
    expect(read).toHaveBeenCalledTimes(1)

    expect(await server.retryImport()).toMatchObject({ state: 'failed' })
    read.mockImplementation(async () => source())
    expect(await server.retryImport()).toEqual({ state: 'done', warnings: ['A clock was left out'] })
    expect(await server.readConfig(config.screens)).toEqual(source().config)
  })

  it('because nothing is read in 60 seconds ignores a later answer', async () => {
    vi.useFakeTimers()
    try {
      let answer = (_result: unknown) => {}
      read.mockImplementationOnce(() => new Promise(resolve => (answer = resolve)))
      const server = await start()
      const status = server.importStatus()
      await vi.advanceTimersByTimeAsync(60_000)
      expect(await status).toEqual({ state: 'failed', error: 'The old data was not read in 60 seconds', warnings: [] })
      answer(source())
      await vi.advanceTimersByTimeAsync(10)
      expect(await contents()).toEqual({})
      expect(await server.importStatus()).toMatchObject({ state: 'failed' })
      expect(await server.retryImport()).toMatchObject({ state: 'done' })
    }
    finally {
      vi.useRealTimers()
    }
  })

  const COPIES = ['devices.json.bak', 'devices.json.corrupt-1700000000000']
  it.each(COPIES.flatMap(key => [
    { key, of: 'this server', text: JSON.stringify(source().devices) },
    { key, of: 'nobody knows', text: '{"cut' },
  ]))('because $key is of $of leaves it alone', async ({ key, text }) => {
    await storage.setItem(key, text)
    const server = await start()
    expect(await server.importStatus()).toMatchObject({ state: 'failed', error: `${key} can hold devices that were paired with this server` })
    expect(await contents()).toEqual({ [key]: text })
    await server.skipImport()
    expect((await contents())[key]).toBe(text)
  })

  it.each(COPIES)('is not because of a %s of the earlier app, which is moved', async (key) => {
    for (const text of [OLD_DEVICES, JSON.stringify({ [ID]: { name: 'No key' } })]) {
      storage = mountByos()
      await storage.setItem(key, text)
      const server = await start()
      expect(await server.importStatus()).toMatchObject({ state: 'done' })
      expect(await contents()).toMatchObject({ [`${key}.before-import`]: text })
      expect(await storage.hasItem(key)).toBe(false)
      // it does not come back in the place of a damaged file
      await storage.setItem('devices.json', '{"cut')
      await expect(server.readDevices()).rejects.toThrow(server.BlockedFileError)
    }
  })

  it.each([2, 3, 4, 5, 6, 7])('at write %i puts the backup of the earlier app back when it is skipped', async (write) => {
    const broken = failingStorage(write)
    broken.on = false
    await storage.setItem('devices.json.bak', OLD_DEVICES)
    broken.on = true
    const server = await start()
    expect((await server.importStatus()).state).toBe('failed')
    broken.on = false
    expect(await server.skipImport()).toEqual({ state: 'skipped', warnings: [] })
    const { 'import.json': _marker, ...others } = await contents()
    expect(others).toEqual({ 'devices.json.bak': OLD_DEVICES })
    expect(await server.readDevices()).toEqual({})
  })

  it('leaves damaged devices to their backup when it is skipped', async () => {
    await storage.setItem('devices.json', '{"cut')
    await storage.setItem('devices.json.bak', JSON.stringify(source().devices))
    const server = await start()
    expect(await server.importStatus()).toMatchObject({ state: 'failed' })
    await server.skipImport()
    expect(Object.keys(await server.readDevices())).toEqual([ID])
  })

  it('is tried again on the next start', async () => {
    read.mockRejectedValueOnce(new Error('no'))
    expect(await (await start()).importStatus()).toMatchObject({ state: 'failed' })
    expect(await (await start()).importStatus()).toMatchObject({ state: 'done' })
  })

  it('is skipped for good, and the devices start empty', async () => {
    await storage.setItem('devices.json', OLD_DEVICES)
    read.mockRejectedValue(new Error('no'))
    const server = await start()
    await server.importStatus()
    expect(await server.skipImport()).toEqual({ state: 'skipped', warnings: [] })
    expect(await server.readDevices()).toEqual({})
    expect(await marker()).toMatchObject({ state: 'skipped' })
    expect(Object.keys(await contents())).toEqual(['devices.json.before-import', 'import.json'])
    expect((await contents())['devices.json.before-import']).toBe(OLD_DEVICES)
    expect(await (await start()).importStatus()).toEqual({ state: 'skipped', warnings: [] })
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('stays skipped when the server stops while it is skipped', async () => {
    read.mockRejectedValue(new Error('no'))
    // staged, the old devices, the devices removed, the marker, and the staged one removed
    for (const write of [2, 3, 4, 5]) {
      const broken = failingStorage(write)
      broken.on = false
      await storage.setItem('devices.json', OLD_DEVICES)
      const server = await start()
      await server.importStatus()
      broken.on = true
      expect((await server.skipImport())!.state).toBe(write === 5 ? 'skipped' : 'failed')
      broken.on = false
      read.mockClear()
      expect(await (await start()).importStatus(), String(write)).toEqual({ state: 'skipped', warnings: [] })
      expect(read).not.toHaveBeenCalled()
      expect(Object.keys(await contents())).toEqual(['devices.json.before-import', 'import.json'])
    }
  })
})

describe('the routes', () => {
  it('answer 503 while it has failed, and the state says why', async () => {
    read.mockRejectedValue(new Error('No playlist in the export'))
    const send = await startApp()
    for (const [method, path, body] of [['GET', '/api/setup'], ['GET', '/api/display'], ['POST', '/api/log', { logs: [{}] }], ['PUT', '/api/admin/config', (await start()).sanitizeConfig({}, [])], ['POST', '/api/admin/pairing', { open: true }]] as const) {
      const { status, text } = await send(method, path, body)
      expect(status, path).toBe(503)
      expect(text, path).not.toContain('No playlist')
    }
    const { status, json } = await send('GET', '/api/admin/state')
    expect(status).toBe(200)
    expect(json as State).toMatchObject({
      devices: [],
      notices: [],
      pairingUntil: null,
      config: { screens: [], connections: [] },
      import: { state: 'failed', error: 'No playlist in the export', warnings: [] },
    })
  })

  it('run it again, dismiss its warnings, and skip only what failed', async () => {
    read.mockRejectedValueOnce(new Error('no'))
    const send = await startApp()
    expect((await send('GET', '/api/admin/state')).json.import.state).toBe('failed')
    expect(await send('POST', '/api/admin/import/retry')).toMatchObject({ status: 200, json: { state: 'done', warnings: ['A clock was left out'] } })
    expect((await send('POST', '/api/admin/import/skip')).status).toBe(409)
    const { json, text } = await send('GET', '/api/admin/state')
    expect(json).toMatchObject({ import: { state: 'done', warnings: ['A clock was left out'] }, devices: [{ id: ID }] })
    // the note is meant to be read, and holds this text
    expect(text.replace(`"text":"${SECRET}"`, '')).not.toContain(SECRET)

    expect(await (await start()).importStatus()).toMatchObject({ warnings: ['A clock was left out'] })
    expect((await send('DELETE', '/api/admin/import/warnings')).json).toEqual({ ok: true })
    expect((await send('GET', '/api/admin/state')).json.import).toEqual({ state: 'done', warnings: [] })
    expect(await marker()).toMatchObject({ id: 'old-app', state: 'done', warnings: [] })
    expect(await (await start()).importStatus()).toEqual({ state: 'done', warnings: [] })
  })

  it('skip a failed one', async () => {
    read.mockRejectedValue(new Error('no'))
    const send = await startApp()
    expect(await send('POST', '/api/admin/import/skip')).toMatchObject({ status: 200, json: { state: 'skipped', warnings: [] } })
    expect((await send('GET', '/api/setup')).json).toMatchObject({ status: 404 })
  })
})

describe('the check', () => {
  type Any = any
  const check = async (edit: (result: Any) => void) => {
    const { checkImport } = await import('../server/utils/importing/import-check')
    const result = source()
    edit(result)
    return checkImport(result, config.screens)
  }
  const items = (result: Any) => result.config.playlists[0].items

  it.each<[string, (result: Any) => void, string]>([
    ['an unknown key', r => r.store = { a: SECRET }, '"store" is not known'],
    ['warnings', r => r.warnings = SECRET, '`warnings`'],
    ['no config', r => delete r.config, '`config`'],
    ['the revision', r => r.config.revision = SECRET, '`revision` of the config'],
    ['the minutes', r => r.config.minutes = 0, '`minutes` of the config'],
    ['a list', r => r.config.screens = SECRET, '`screens` of the config'],
    ['too many', r => r.config.connections = Array.from({ length: 51 }, () => SECRET), '50 connections at most'],
    ['an entry', r => r.config.screens[1] = SECRET, 'Screen 2 has to be an object'],
    ['an id', r => r.config.screens[1].id = SECRET, 'Screen 2: its id'],
    ['a reserved id', r => r.config.connections[0].id = 'env', 'Connection 1: the id "env" is reserved'],
    ['an id taken by another kind', r => r.config.mashups[0].id = 's', 'Mashup 1: its id "s" is taken'],
    ['a long name', r => r.config.screens[0].name = SECRET.repeat(9), 'Screen "s": its name'],
    ['no name', r => r.config.playlists[0].name = '', 'Playlist "p": its name'],
    ['a type', r => r.config.screens[0].type = SECRET.repeat(9), 'Screen "s" (Visits): its type'],
    ['settings', r => r.config.screens[0].settings = SECRET, 'Screen "s" (Visits): `settings`'],
    ['an unknown setting', r => r.config.screens[0].settings.color = SECRET, 'Screen "s" (Visits): "color" is not known'],
    ['a missing setting', r => delete r.config.screens[0].settings.days, 'Screen "s" (Visits): "days" is missing'],
    ['a text', r => r.config.screens[0].settings.site = [SECRET], '"site" has to be a text of 500'],
    ['a number', r => r.config.screens[0].settings.days = SECRET, '"days" has to be a number, 1 or more, 30 or less'],
    ['a number out of range', r => r.config.screens[0].settings.days = 31, '"days" has to be a number'],
    ['a toggle', r => r.config.screens[0].settings.chart = SECRET, '"chart" has to be true or false'],
    ['an option', r => r.config.screens[0].settings.unit = SECRET, '"unit" has to be one of its options'],
    ['a connection that does not exist', r => r.config.screens[0].settings.server = SECRET, '"server" has to be empty, "env", or the id of a "umami"'],
    ['a connection of another type', (r) => {
      r.config.connections.push({ id: 'other', type: 'plain', name: 'Plain', revision: 1, settings: { host: '' } })
      r.config.screens[0].settings.server = 'other'
    }, '"server" has to be'],
    ['settings without a form', r => r.config.screens.push({ id: 'f', type: 'free', name: 'Free', settings: { a: SECRET } }), 'Screen "f" (Free): "a" is not known'],
    ['a setting that cannot be kept', r => r.config.screens.push({ id: 'g', type: 'gone', name: 'Gone', settings: { a: [SECRET] } }), 'Screen "g" (Gone): "a" has to be'],
    ['the type of a connection', r => r.config.connections[0].type = 'gone', 'Connection "home" (Home): its type'],
    ['the revision of a connection', r => r.config.connections[0].revision = -1, 'Connection "home" (Home): `revision`'],
    ['a password', r => r.config.connections[0].settings.password = { SECRET }, 'Connection "home" (Home): "password" has to be a text'],
    ['a layout', r => r.config.mashups[0].layout = SECRET, 'Mashup "m" (Both): its layout'],
    ['too few parts', r => r.config.mashups[0].parts = ['s'], 'Mashup "m" (Both): `parts`'],
    ['a part', r => r.config.mashups[0].parts[1] = SECRET, 'Mashup "m" (Both): part 2'],
    ['no playlist', r => r.config.playlists = [], 'needs a playlist'],
    ['items', r => r.config.playlists[0].items = SECRET, 'Playlist "p" (Main): `items`'],
    ['too many items', r => r.config.playlists[0].items = Array.from({ length: 101 }, () => SECRET), '100 entries at most'],
    ['an item', r => items(r)[1] = SECRET, 'entry 2 has to be an object'],
    ['the id of an item', r => items(r)[1].id = SECRET, 'entry 2: its id'],
    ['the same item id', r => items(r)[1].id = 'i', 'entry 2: its id "i" is taken'],
    ['a ref', r => items(r)[0].ref = `screen:${SECRET}`, 'entry 1: `ref`'],
    ['the minutes of an item', r => items(r)[0].minutes = SECRET, 'entry 1: `minutes`'],
    ['the minutes of trmnl.com', r => items(r)[2].minutes = 5, 'entry 3: `minutes` has to be null'],
    ['the default playlist', r => r.config.defaultPlaylist = SECRET, '`defaultPlaylist`'],
    ['what would be dropped', r => r.config.playlists[0].color = SECRET, '`config.playlists[0].color`'],
    ['no devices', r => r.devices = [SECRET], '`devices`'],
    ['the id of a device', r => r.devices[SECRET] = {}, 'Device 2: its key'],
    ['a device', r => r.devices[ID] = SECRET, `Device ${ID} has to be an object`],
    ['an unknown key of a device', r => r.devices[ID].token = SECRET, `Device ${ID}: "token" is not known`],
    ['the name of a device', r => r.devices[ID].name = SECRET.repeat(9), `Device ${ID}: its name`],
    ['the playlist of a device', r => r.devices[ID].playlist = SECRET, `Device ${ID}: \`playlist\``],
    ['no key', r => r.devices[ID].apiKey = '', `Device ${ID}: \`apiKey\``],
    ['pending', r => r.devices[ID].pending = false, `Device ${ID}: \`pending\``],
    ['the trmnl.com key', r => r.devices[ID].cloudKey = SECRET.repeat(20), `Device ${ID}: \`cloudKey\``],
    ['a date', r => r.devices[ID].added = SECRET, `Device ${ID}: \`added\``],
    ['the name of a store', r => r.stores[`${SECRET} `] = {}, 'Store 2: its name'],
    ['a reserved store', r => r.stores.logs = { SECRET }, 'Store "logs"'],
    ['a store', r => r.stores['my-app'] = [SECRET], 'Store "my-app" has to be an object'],
  ])('refuses %s, and says where', async (_name, edit, message) => {
    const error = await check(edit).then(() => undefined, (error: Error) => error)
    expect(error?.message).toContain(message)
    expect(error?.message).not.toContain(SECRET)
  })

  it('keeps a screen that is not in the build, and warns about it', async () => {
    const { config, warnings } = await check(r => r.config.screens.push({ id: 'g', type: 'gone', name: 'Gone', settings: { a: SECRET } }))
    expect(config.screens[2]).toMatchObject({ id: 'g', settings: { a: SECRET }, unavailable: true })
    expect(warnings).toEqual(['A clock was left out', 'Screen "g" (Gone): "gone" is not in this build. It is kept, and not shown.'])
  })

  it('takes no connections, no stores and no warnings', async () => {
    expect(await check((r) => {
      delete r.config.connections
      delete r.stores
      delete r.warnings
      r.config.screens[0].settings.server = 'env'
    })).toMatchObject({ config: { connections: [] }, stores: {}, warnings: [] })
  })

  it.each([0, undefined, null])('takes the revision %s of a connection, whose key changes with the next edit', async (revision) => {
    read.mockImplementation(async () => {
      const result = source()
      Object.assign(result.config.connections![0]!, { revision })
      return result
    })
    const server = await start()
    const before = await server.readConfig(config.screens)
    expect(before.connections).toMatchObject([{ id: 'home', revision: 1 }])
    const keyOf = (config: Config) => (server.resolveItem(config, 'screen:s') as unknown as { settings: { server: { key: string } } }).settings.server.key
    const edited = structuredClone(before)
    edited.connections[0]!.name = 'House'
    const { saved, config: after } = await server.writeConfig(config.screens, edited)
    expect(saved).toBe(true)
    expect(keyOf(before)).toBe('umami:home:1')
    expect(keyOf(after)).not.toBe(keyOf(before))
  })

  it('keeps what it knows of the last status of a device', async () => {
    const { devices, warnings } = await check(r => Object.assign(r.devices[ID].status, { battery: 4.1, model: null, showing: 'screen:s', extra: SECRET }))
    expect(devices[ID]!.status).toEqual({ ...status, battery: 4.1, showing: 'screen:s' })
    expect(warnings).toEqual(['A clock was left out'])
  })

  it.each([SECRET, null, { ...status, width: SECRET }, { ...status, seen: SECRET }, { ...status, showing: SECRET }, { ...status, rssi: SECRET }])('leaves a status out that it cannot read, and warns: %j', async (wrong) => {
    const { devices, warnings } = await check(r => r.devices[ID].status = wrong)
    const { status: _status, ...device } = source().devices[ID]!
    expect(devices[ID]).toEqual(device)
    expect(warnings).toEqual(['A clock was left out', `Device ${ID}: its last status could not be read, and was left out.`])
  })
})
