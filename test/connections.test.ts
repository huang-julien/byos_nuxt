import { H3 } from 'nitro/h3'
import type { Storage } from 'unstorage'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dropLostSecrets } from '#byos'
import type { Config, Connection, SavedConnection, ScreenField, ScreenSettings, State } from '#byos'
import saveConfig from '../server/api/admin/config.put'
import previewDraft from '../server/api/admin/preview.post'
import readState from '../server/api/admin/state.get'
import { resolveByosItem } from '../server/utils/byos/byos'
import type { ResolvedScreen } from '../server/utils/byos/config'
import { configProblem, readConfig, resolveItem, sanitizeConfig } from '../server/utils/byos/config'
import { byosSecretFilter } from '../server/utils/byos/secrets'
import { mountByos } from './stubs/storage'

const SECRET = 'hunter2 & "co"'
const URL = 'http://umami.lan:3000'
const files = ['stats', 'note']

const config = vi.hoisted(() => ({
  appSecret: 'a-secret-that-is-only-used-by-tests',
  app: { baseURL: '/' },
  screens: ['stats', 'note'],
  umami: { url: '', password: '' } as Record<string, unknown> | string,
  trmnl: { imagePath: '/trmnl/image', refreshRate: 300 },
}))
vi.mock('nuxt/internal/server-runtime-config', () => ({ useRuntimeConfig: () => config }))
const drawn = vi.hoisted(() => [] as Array<{ draft?: ResolvedScreen }>)
vi.mock('#trmnl/screens', () => ({
  renderTrmnlScreenHtml: async (_name: string, props: object) => {
    drawn.push(props)
    return null
  },
}))

const app = new H3()
app.get('/state', readState as never)
app.put('/config', saveConfig as never)
app.post('/preview', previewDraft as never)

async function send(method: string, path: string, body?: object) {
  const response = await app.fetch(new Request(`http://byos.local${path}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }))
  const text = await response.text()
  expect(text).not.toContain('hunter2')
  return { status: response.status, json: text ? JSON.parse(text) : undefined }
}
const state = async () => (await send('GET', '/state')).json as State
/** Saves the config as the dashboard has it, once `change` was at it. */
async function change(edit: (config: Config, home: SavedConnection) => unknown) {
  const { config } = await state()
  edit(config, config.connections![0]!)
  return send('PUT', '/config', config)
}
const stored = async () => (await storage.getItem<Config>('config.json'))!.connections!
const resolved = async (ref = 'screen:s') => (await resolveByosItem(ref) as ResolvedScreen).settings.server as Connection | null
const home = { id: 'home', type: 'umami', name: 'Home', revision: 4, settings: { url: URL, password: SECRET } }
const settings = (server: string) => ({ server, site: '', days: 7, chart: true, unit: 'day' })

let storage: Storage
beforeEach(async () => {
  config.umami = { url: '', password: '' }
  drawn.length = 0
  storage = mountByos()
  await storage.setItem('config.json', {
    version: 1,
    revision: 3,
    screens: [{ id: 's', type: 'stats', name: 'Visits', settings: settings('home') }],
    mashups: [{ id: 'm', name: 'Both', layout: '1Lx1R', parts: ['s', ''] }],
    connections: [home],
  })
})

describe('sanitizeConfig', () => {
  const connections = (input: unknown, others = {}) => sanitizeConfig({ ...others, connections: input }, files).connections

  it('always answers a list', () => {
    for (const input of [undefined, null, {}, [null, 1]]) expect(connections(input)).toEqual([])
  })

  it('keeps a connection whose type is gone, and marks it', () => {
    const gone = { id: 'a', type: 'gone', name: 'Old', revision: 2, settings: { token: SECRET } }
    expect(connections([gone])).toEqual([{ ...gone, unavailable: true }])
  })

  it('fills in the form, and refuses an id that is reserved or taken', () => {
    expect(connections([
      { id: 'a', type: 'umami', settings: { password: true, extra: 1 } },
      { id: 'env', type: 'umami' },
      { id: 'a', type: 'umami' },
      { id: 's', type: 'umami' },
    ], { screens: [{ id: 's', type: 'note' }] })).toEqual([{ id: 'a', type: 'umami', name: 'Umami', revision: 1, settings: { url: '', password: '' } }])
  })

  it('keeps the choice of a screen as the id of a connection', () => {
    const choice = (server: unknown) => sanitizeConfig({ screens: [{ id: 's', type: 'stats', settings: { server } }] }, files).screens[0]!.settings.server
    expect(['home', 'env', '', false, 'Not An Id', undefined].map(choice)).toEqual(['home', 'env', '', '', '', ''])
  })
})

describe('configProblem', () => {
  const problem = (input: object) => configProblem({ ...sanitizeConfig({}, files), ...input })

  it('accepts a config without connections', () => {
    expect(problem({ connections: undefined })).toBeUndefined()
  })

  it('refuses what is not a list, what is too long, and the reserved id', () => {
    expect(problem({ connections: {} })).toContain('`connections`')
    expect(problem({ connections: Array.from({ length: 51 }, (_, index) => ({ id: `c${index}` })) })).toContain('50 connections at most')
    expect(problem({ connections: [{ id: 'a', type: 'umami', name: 'Home', settings: { url: 'u'.repeat(501) } }] })).toContain('"Address" of the connection "Home" is longer than 500')
    for (const kind of ['connections', 'screens', 'mashups', 'playlists']) expect(problem({ [kind]: [{ id: 'env', items: [] }] }), kind).toContain('"env" is reserved')
  })
})

describe('a save', () => {
  it('counts the changes of a connection, whatever revision is sent', async () => {
    expect((await change(() => {})).json.connections[0].revision).toBe(4)
    expect((await change((_config, home) => home.revision = 99)).json.connections[0].revision).toBe(4)
    let last = 4
    for (const edit of [{ name: 'House' }, { settings: { url: `${URL}/path`, password: true } }, { settings: { url: `${URL}/path`, password: 'new' } }]) {
      const { revision } = (await change((_config, home) => Object.assign(home, edit))).json.connections[0]
      expect(revision).toBeGreaterThan(last)
      last = revision
    }
    const { json } = await change(config => config.connections!.push({ id: 'two', type: 'umami', name: 'Two', revision: 9, settings: { url: URL, password: 'x' } }))
    expect(json.connections[0].revision).toBe(last)
    expect(json.connections[1].revision).toBeGreaterThan(9)
  })

  it('never gives an id the revision it had before', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 })
    try {
      const seen = new Set([4])
      const rename = async (name: string) => (await change((_config, home) => home.name = name)).json.connections[0].revision as number
      const backup = (await storage.getItem('config.json', { type: 'text' }))!
      const add = async (revision: number) => {
        expect(seen).not.toContain(revision)
        seen.add(revision)
        vi.advanceTimersByTime(1)
      }
      // twice in the same millisecond
      const first = await rename('One')
      expect(await rename('Two')).toBe(first + 1)
      await add(first)
      vi.advanceTimersByTime(1)
      await storage.setItem('config.json', backup)
      await add(await rename('Three'))
      await change((config) => {
        config.screens[0]!.settings.server = ''
        config.connections = []
      })
      const { json } = await change(config => config.connections!.push({ ...home, revision: 1 }))
      await add(json.connections[0].revision)
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('keeps, replaces and clears a password that is never sent back', async () => {
    expect((await state()).config.connections![0]!.settings).toEqual({ url: URL, password: true })
    await change((_config, home) => home.name = 'House')
    expect((await stored())[0]!.settings.password).toBe(SECRET)
    await change((_config, home) => home.settings.password = 'new')
    expect((await stored())[0]!.settings.password).toBe('new')
    expect((await change((_config, home) => home.settings.password = false)).json.connections[0].settings.password).toBe(false)
    expect((await stored())[0]!.settings.password).toBe('')
  })

  it('keeps the settings of a type that came back since the dashboard was loaded', async () => {
    // what a dashboard has that was loaded without the type
    const { status, json } = await change((_config, home) => Object.assign(home, { name: 'House', unavailable: true, settings: {} }))
    expect(status).toBe(200)
    expect(json.connections[0]).toMatchObject({ name: 'House', settings: { url: URL, password: true } })
    expect((await stored())[0]!.settings).toEqual({ url: URL, password: SECRET })
  })

  it('does not take the word of an entry of another type for it', async () => {
    const { status } = await change((_config, home) => Object.assign(home, { type: 'plain', unavailable: true, settings: {} }))
    expect(status).toBe(400)
  })

  it('refuses a kept password for another server', async () => {
    expect(await change((_config, home) => home.settings.url = 'http://evil.example'))
      .toMatchObject({ status: 400, json: { message: 'Home: Enter "Password" again: "Address" is on another server now' } })
    expect((await stored())[0]).toEqual(home)
    expect((await change((_config, home) => home.settings = { url: 'http://new.example', password: 'new' })).status).toBe(200)
  })

  it('refuses another type', async () => {
    expect(await change((_config, home) => Object.assign(home, { type: 'plain', settings: {} })))
      .toMatchObject({ status: 400, json: { message: 'Home: the type of a connection cannot change' } })
  })

  it('refuses to remove a connection that is used, and a screen that uses an unknown one', async () => {
    expect(await change(config => config.connections = []))
      .toMatchObject({ status: 400, json: { message: '"Home" is still used by the screen "Visits"' } })
    expect(await change(config => config.screens[0]!.settings.server = 'nope'))
      .toMatchObject({ status: 400, json: { message: 'The screen "Visits" uses a connection that does not exist' } })
    // of another type
    expect((await change((config) => {
      config.connections!.push({ id: 'p', type: 'plain', name: 'Plain', revision: 1, settings: { host: '' } })
      config.screens[0]!.settings.server = 'p'
    })).status).toBe(400)
    expect((await change((config) => {
      config.connections = []
      config.screens[0]!.settings.server = ''
    })).status).toBe(200)
    expect(await stored()).toEqual([])
  })

  it('is not blocked by a choice that was already gone, and refuses a new one', async () => {
    const screen = { id: 's', type: 'stats', name: 'Visits', settings: settings('gone') }
    await storage.setItem('config.json', { version: 1, revision: 3, screens: [screen], connections: [home] })
    expect((await change(config => config.minutes = 20)).status).toBe(200)
    expect((await change(config => config.screens[0]!.settings.server = 'other')).status).toBe(400)
    expect((await change(config => config.screens.push({ ...screen, id: 'copy' }))).status).toBe(400)
    expect(await resolved()).toBeNull()
  })

  it('refuses an id that two entries have, and connections that are not a list', async () => {
    expect(await change(config => config.connections!.push({ ...home, id: 's' }))).toMatchObject({ status: 400, json: { message: 'The id "s" is used by two entries' } })
    expect((await change(config => config.playlists[0]!.id = 'm')).status).toBe(400)
    for (const connections of [null, {}, 'home', 0]) {
      expect((await change(config => Object.assign(config, { connections }))).status, String(connections)).toBe(400)
    }
    expect(await stored()).toEqual([home])
  })

  it('leaves the connections alone when it has none', async () => {
    expect((await change(config => delete config.connections)).status).toBe(200)
    expect(await stored()).toEqual([home])
  })

  it('answers 409 for an older revision', async () => {
    const { config: mine } = await state()
    await change(() => {})
    expect((await send('PUT', '/config', { ...mine, connections: [] })).status).toBe(409)
  })
})

describe('dropLostSecrets', () => {
  it('only turns a kept password into none when there is none to keep', () => {
    const fields: ScreenField[] = [
      { key: 'chart', label: 'Chart', type: 'toggle', default: true },
      { key: 'password', label: 'Password', type: 'password' },
    ]
    const after = (password: string | boolean, saved?: ScreenSettings) => {
      const settings: ScreenSettings = { chart: true, password }
      dropLostSecrets(fields, settings, saved)
      return settings
    }
    expect(after(true, { password: true })).toEqual({ chart: true, password: true })
    expect(after(true, { password: false })).toEqual({ chart: true, password: false })
    expect(after(true)).toEqual({ chart: true, password: false })
    expect(after('typed')).toEqual({ chart: true, password: 'typed' })
  })
})

describe('what a screen gets', () => {
  const choose = (server: string) => storage.setItem('config.json', { version: 1, screens: [{ id: 's', type: 'stats', settings: settings(server) }], connections: [home] })
  const env = { id: 'env', key: 'umami:env:0', name: 'Umami', settings: { url: 'http://env.lan', password: SECRET, extra: 'kept' } }

  it('is the saved connection, on its own and in a mashup', async () => {
    const connection = { id: 'home', key: 'umami:home:4', name: 'Home', settings: home.settings }
    expect(await resolved()).toEqual(connection)
    expect(resolveItem(await readConfig(files), 'mashup:m')).toMatchObject({ parts: [{ settings: { server: connection, days: 7 } }, null] })
  })

  it('is the one of the environment when it is chosen, or when none is', async () => {
    for (const choice of ['', 'env']) {
      config.umami = { url: ' ' }
      await choose(choice)
      expect(await resolved(), choice).toBeNull()
      expect((await state()).envConnections).toEqual([])
      config.umami = env.settings
      expect(await resolved(), choice).toEqual(env)
      expect((await state()).envConnections).toEqual(['umami'])
    }
    config.umami = 'http://not.an.object'
    expect(await resolved()).toBeNull()
  })

  it('is null when it is gone, and never the one of the environment', async () => {
    config.umami = env.settings
    await choose('gone')
    expect(await resolved()).toBeNull()
  })

  it('is the saved one in a preview', async () => {
    const preview = (settings: ScreenSettings) => send('POST', '/preview?type=stats', settings)
    await preview({ server: 'home' })
    expect(drawn.at(-1)!.draft!.settings.server).toMatchObject({ key: 'umami:home:4', settings: { password: SECRET } })
    await preview({ server: 'gone' })
    expect(drawn.at(-1)!.draft!.settings.server).toBeNull()
  })

  it.each(['home', 'env'])('has its passwords taken out of the errors: %s', async (choice) => {
    config.umami = env.settings
    await choose(choice)
    const { inText, inError } = byosSecretFilter([await resolveByosItem('screen:s') as ResolvedScreen])
    expect(inText(`a ${SECRET} b ${encodeURIComponent(SECRET)}`)).toBe('a ••• b •••')
    expect((inError(new Error(SECRET)) as Error).message).toBe('•••')
  })

  it('has every text of the environment taken out, but its address', async () => {
    config.umami = { url: 'http://env.lan', token: 'not-in-the-form', more: { key: 'deeper' }, empty: '' }
    await choose('env')
    const { inText } = byosSecretFilter([await resolveByosItem('screen:s') as ResolvedScreen])
    expect(inText('http://env.lan not-in-the-form deeper')).toBe('http://env.lan ••• •••')
  })

  it('is taken out of an error that is its own cause', async () => {
    const { inError } = byosSecretFilter([await resolveByosItem('screen:s') as ResolvedScreen])
    const [outer, inner] = [new Error(`a ${SECRET}`), new Error(`b ${SECRET}`)]
    outer.cause = inner
    inner.cause = outer
    expect(inError(outer)).toMatchObject({ message: 'a •••', cause: { message: 'b •••' } })
  })
})
