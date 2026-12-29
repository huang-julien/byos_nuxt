import { H3 } from 'nitro/h3'
import type { Storage } from 'unstorage'
import memory from 'unstorage/drivers/memory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deriveTrmnlApiKey } from '#trmnl/server'
import saveConfig from '../server/api/admin/config.put'
import remove from '../server/api/admin/devices/[id].delete'
import update from '../server/api/admin/devices/[id].put'
import accept from '../server/api/admin/devices/[id]/accept.post'
import dismiss from '../server/api/admin/notices/index.delete'
import startOver from '../server/api/admin/notices/start-over.post'
import state from '../server/api/admin/state.get'
import display from '../server/api/display.get'
import log from '../server/api/log.post'
import setup from '../server/api/setup.get'
import { setPairing } from '../server/utils/byos/devices'
import type { State } from '../shared/byos'
import { mountByos, slowDriver } from './stubs/storage'

const ID = 'AA:BB:CC:DD:EE:01'
const REFUSED = { status: 202 }

const config = vi.hoisted(() => ({
  appSecret: 'a-secret-that-is-only-used-by-tests',
  app: { baseURL: '/' },
  screens: ['note'],
  trmnl: { imagePath: '/trmnl/image', refreshRate: 300 },
}))
vi.mock('nuxt/internal/server-runtime-config', () => ({ useRuntimeConfig: () => config }))
// the screens a device was sent, and their props: nothing is drawn
const drawn = vi.hoisted(() => [] as Array<{ name: string, props: Record<string, unknown> }>)
vi.mock('#trmnl/screens', () => ({
  readTrmnlAsset: async () => undefined,
  renderTrmnlScreenHtml: async (name: string, props: Record<string, unknown>) => {
    drawn.push({ name, props })
    return null
  },
}))

const app = new H3()
app.get('/api/setup', setup as never)
app.get('/api/display', display as never)
app.post('/api/log', log as never)
app.get('/api/admin/state', state as never)
app.put('/api/admin/devices/:id', update as never)
app.delete('/api/admin/devices/:id', remove as never)
app.post('/api/admin/devices/:id/accept', accept as never)
app.put('/api/admin/config', saveConfig as never)
app.delete('/api/admin/notices', dismiss as never)
app.post('/api/admin/notices/start-over', startOver as never)

let storage: Storage
beforeEach(() => {
  drawn.length = 0
  storage = mountByos()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
})

const send = (path: string, init: RequestInit = {}) => app.fetch(new Request(`http://byos.local:3000${path}`, init))
const admin = (method: string, body?: object) =>
  send(`/api/admin/devices/${encodeURIComponent(ID)}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
const ask = async (key: string) => (await send('/api/display', { headers: { 'id': ID, 'access-token': key } })).json()
const register = async () => (await send('/api/setup', { headers: { id: ID } })).json() as Promise<{ status: number, api_key?: string }>
const acceptIt = (id = ID) => send(`/api/admin/devices/${encodeURIComponent(id)}/accept`, { method: 'POST' })
const readState = async () => {
  const response = await send('/api/admin/state')
  expect(response.status).toBe(200)
  return await response.json() as State
}
const stored = async () => (await storage.getItem<Record<string, object>>('devices.json'))!

async function pair() {
  await setPairing(true)
  const { api_key: key } = await register()
  expect(key).toMatch(/^[0-9a-f]{32}$/)
  return key!
}

async function sendLog(key: string) {
  const headers = { 'id': ID, 'access-token': key, 'content-type': 'application/json' }
  await send('/api/log', { method: 'POST', headers, body: '{"logs":[{"message":"hello"}]}' })
  const { devices } = await (await send('/api/admin/state')).json() as { devices: Array<{ logs: unknown[] }> }
  return devices[0]?.logs.length
}

describe('the key of a device', () => {
  it('opens the display and the logs, and no other key does', async () => {
    const key = await pair()
    expect((await stored())[ID]).toMatchObject({ apiKey: key })
    for (const wrong of ['', 'wrong', `${key}0`, await deriveTrmnlApiKey(ID)]) {
      expect(await ask(wrong), wrong).toEqual(REFUSED)
      expect(await sendLog(wrong), wrong).toBe(0)
    }
    expect(await ask(key)).toMatchObject({ status: 0 })
    expect(await sendLog(key)).toBe(1)
  })

  it('is given once, even while pairing is open', async () => {
    const key = await pair()
    await setPairing(true)
    expect(await register()).toEqual({ status: 404, message: 'Device not registered' })
    expect(await ask(key)).toMatchObject({ status: 0 })
  })

  it('stops working when the device is removed, and is another one after that', async () => {
    const key = await pair()
    expect((await admin('DELETE')).status).toBe(200)
    expect(await ask(key)).toEqual(REFUSED)
    expect(await ask(await deriveTrmnlApiKey(ID))).toEqual(REFUSED)
    const other = await pair()
    expect(other).not.toBe(key)
    expect(await ask(key)).toEqual(REFUSED)
    expect(await ask(other)).toMatchObject({ status: 0 })
  })

  it('is missing for a device paired by an older version, until it is paired again', async () => {
    const legacy = { name: 'Hall', playlist: 'p', cloudKey: 'cloud', added: '2026-01-01T00:00:00.000Z' }
    await storage.setItem('devices.json', { [ID]: legacy })
    expect(await ask(await deriveTrmnlApiKey(ID))).toEqual(REFUSED)
    expect((await register()).status).toBe(404)
    const key = await pair()
    expect((await stored())[ID]).toEqual({ ...legacy, apiKey: key, pending: true })
    expect(await ask(key)).toMatchObject({ status: 0 })
  })

  it('never reaches the dashboard or the logs of the server', async () => {
    const key = await pair()
    await ask(key)
    const answers = await Promise.all([send('/api/admin/state'), admin('PUT', { name: 'Hall', apiKey: 'chosen' })])
    const texts = await Promise.all([...answers, await admin('DELETE')].map(answer => answer.text()))
    expect(texts[0]).toContain(ID)
    expect(texts.join()).not.toMatch(new RegExp(`${key}|apiKey`))
    expect(JSON.stringify([vi.mocked(console.log).mock.calls, vi.mocked(console.error).mock.calls])).not.toContain(key)
  })

  it('cannot be set from the dashboard', async () => {
    const key = await pair()
    expect((await admin('PUT', { name: 'Hall', apiKey: 'chosen' })).status).toBe(200)
    expect((await stored())[ID]).toMatchObject({ name: 'Hall', apiKey: key })
  })

  it('cannot be checked while the storage fails: the device keeps its image', async () => {
    const key = await pair()
    const driver = memory()
    const answers = { fail: true }
    const devices = await stored()
    storage = mountByos({
      ...driver,
      getItem: (name, options) => {
        if (answers.fail) throw new Error('unreachable')
        return driver.getItem(name, options)
      },
    })
    await storage.setItem('devices.json', devices)
    expect(await ask(key)).toEqual({ status: 0, refresh_rate: 300 })
    expect((await register()).status).toBe(404)
    expect((await send('/api/log', { method: 'POST', headers: { 'id': ID, 'access-token': key }, body: '{}' })).status).toBe(204)
    expect((await send('/api/admin/state')).status).toBe(500)
    answers.fail = false
    expect(await ask(key)).toMatchObject({ status: 0, refresh_rate: 60 })
    expect((await readState()).notices).toEqual([])
  })
})

describe('a call for the next screen', () => {
  it('asks little of the storage', async () => {
    const calls: string[] = []
    storage = mountByos(slowDriver(calls))
    const key = await pair()
    await acceptIt()
    const screens = [{ id: 's', type: 'note', name: 'Note', settings: {} }]
    const playlists = [{ id: 'p', name: 'Main', items: [{ id: 'i', ref: 'screen:s', minutes: null }] }]
    await storage.setItem('config.json', { version: 1, screens, playlists })
    await ask(key)
    calls.length = 0
    expect(await ask(key)).toMatchObject({ status: 0, refresh_rate: 300 })
    // the `byos` screen, which is not drawn here, reads the config once more
    expect(calls).toEqual([
      'get devices.json',
      'get config.json',
      'get positions.json',
      ...['get positions.json', 'set positions.json.bak', 'set positions.json'],
      ...['get devices.json', 'set devices.json.bak', 'set devices.json'],
    ])
  })
})

describe('a pending device', () => {
  it('only gets the welcome screen until it is accepted', async () => {
    const key = await pair()
    const playlists = [{ id: 'p', name: 'Main', items: [{ id: 'i', ref: 'screen:s', minutes: null }] }]
    const screens = [{ id: 's', type: 'note', name: 'Private', settings: {} }]
    const body = JSON.stringify({ revision: 0, minutes: 5, screens, mashups: [], playlists, defaultPlaylist: 'p' })
    expect((await send('/api/admin/config', { method: 'PUT', headers: { 'content-type': 'application/json' }, body })).status).toBe(200)

    for (let call = 0; call < 2; call++) expect(await ask(key)).toMatchObject({ status: 0, refresh_rate: 60 })
    expect(drawn).toHaveLength(2)
    for (const { name, props } of drawn) expect([name, props.pending]).toEqual(['welcome', true])
    expect((await readState()).devices[0]).toMatchObject({ pending: true, status: { showing: 'welcome' } })
    expect(await sendLog(key)).toBe(1)

    for (let time = 0; time < 2; time++) expect(await (await acceptIt()).json()).toEqual({ ok: true })
    const { devices, pairingUntil } = await readState()
    expect(devices[0]).not.toHaveProperty('pending')
    expect(pairingUntil).toBeNull()
    drawn.length = 0
    expect(await ask(key)).toMatchObject({ status: 0, refresh_rate: 300 })
    expect(drawn[0]).toMatchObject({ name: 'byos', props: { item: 'screen:s' } })
  })

  it('has to be known to be accepted', async () => {
    expect((await acceptIt()).status).toBe(404)
    expect((await acceptIt('nope')).status).toBe(400)
  })
})

describe('a damaged file', () => {
  const damage = async (name: string, backup?: object) => {
    await storage.setItem(`${name}.json`, '{')
    if (backup) await storage.setItem(`${name}.json.bak`, backup)
    else await storage.removeItem(`${name}.json.bak`)
  }
  const start = (file: unknown) =>
    send('/api/admin/notices/start-over', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ file }) })

  it('is replaced by its backup, and devices notice nothing', async () => {
    const key = await pair()
    await damage('devices', await stored())
    expect(await ask(key)).toMatchObject({ status: 0, refresh_rate: 60 })
    const { devices, notices } = await readState()
    expect(devices).toHaveLength(1)
    expect(notices).toEqual([{ file: 'devices', restored: true, at: expect.any(String) }])
    expect((await start('devices')).status).toBe(404)
    expect(await (await send('/api/admin/notices', { method: 'DELETE' })).json()).toEqual({ ok: true })
    expect((await readState()).notices).toEqual([])
  })

  it('keeps the images of the devices, and the dashboard open, until the admin acts', async () => {
    const key = await pair()
    const backup = await stored()
    await damage('devices')
    for (let call = 0; call < 2; call++) expect(await ask(key)).toEqual({ status: 0, refresh_rate: 300 })
    await setPairing(true)
    expect((await register()).status).toBe(404)
    expect((await send('/api/log', { method: 'POST', headers: { 'id': ID, 'access-token': key }, body: '{}' })).status).toBe(204)
    await send('/api/admin/notices', { method: 'DELETE' })
    expect(await readState()).toMatchObject({ devices: [], notices: [{ file: 'devices', restored: false }] })

    await storage.setItem('devices.json', backup)
    expect(await ask(key)).toMatchObject({ status: 0, refresh_rate: 60 })
    expect((await readState()).notices).toEqual([])
  })

  it('starts over when the admin says so', async () => {
    const key = await pair()
    for (const name of ['devices', 'config', 'logs', 'pairing']) await damage(name)
    // the logs are only read once the devices are
    expect((await readState()).notices.map(({ file }) => file).sort()).toEqual(['config', 'logs', 'pairing'].concat('devices').sort())
    for (const { file } of (await readState()).notices) expect(await (await start(file)).json(), file).toEqual({ ok: true })
    expect(await readState()).toMatchObject({ devices: [], notices: [], pairingUntil: null, config: { revision: 0 } })
    expect(await ask(key)).toEqual(REFUSED)
    expect((await storage.getKeys()).filter(name => name.includes('.corrupt-'))).toHaveLength(4)
    expect((await start(1)).status).toBe(400)
    expect((await start('../devices')).status).toBe(404)
  })

  it('keeps the image of a device when it is the config', async () => {
    const key = await pair()
    await acceptIt()
    await damage('config')
    expect(await ask(key)).toEqual({ status: 0, refresh_rate: 300 })
    expect(await readState()).toMatchObject({ devices: [{ id: ID }], config: { screens: [] }, notices: [{ file: 'config', restored: false }] })
  })

  it('does not hide the devices, or keep one from being removed, when it is the logs', async () => {
    const key = await pair()
    await damage('logs')
    expect(await readState()).toMatchObject({ devices: [{ id: ID, logs: [] }], notices: [{ file: 'logs' }] })
    expect((await admin('DELETE')).status).toBe(200)
    expect(await ask(key)).toEqual(REFUSED)
  })
})
