import type { Storage } from 'unstorage'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TrmnlDevice } from '#trmnl/server'
import type { Playlist } from '../shared/byos'
import { acceptDevice, addLogs, findDevice, isDeviceId, listDevices, noteDevice, pairDevice, pairingUntil, removeDevice, savePosition, setPairing, upcomingItems, updateDevice } from '../server/utils/byos/devices'
import { mountByos, slowDriver } from './stubs/storage'

const ID = 'AA:BB:CC:DD:EE:01'
const OTHER = 'AA:BB:CC:DD:EE:02'
const device = (id = ID, fields: Partial<TrmnlDevice> = {}): TrmnlDevice =>
  ({ id, friendlyId: 'ABC123', width: 800, height: 480, headers: {}, ...fields })
const playlist = (...ids: string[]): Playlist =>
  ({ id: 'p', name: 'Main', items: ids.map(id => ({ id, ref: `screen:${id}`, minutes: null })) })
const next = async (list: Playlist) => (await upcomingItems(ID, list)).map(item => item.id).join('')
const stored = (file: string) => storage.getItem<Record<string, unknown>>(`${file}.json`)

let storage: Storage
beforeEach(() => {
  storage = mountByos()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

async function pair(id = ID) {
  await setPairing(true)
  return await pairDevice(device(id))
}

describe('pairing', () => {
  it('refuses a new device while it is closed', async () => {
    expect(await pairDevice(device())).toBe(false)
    expect(await findDevice(ID)).toBeUndefined()
  })

  it('stays open until a device is accepted', async () => {
    expect(await pair()).toEqual({ apiKey: (await findDevice(ID))!.apiKey })
    expect(await pairDevice(device(OTHER))).toHaveProperty('apiKey')
    expect((await listDevices()).map(({ id, pending }) => [id, pending])).toEqual([[ID, true], [OTHER, true]])
    expect(await acceptDevice(OTHER)).toBe(true)
    expect(await pairingUntil()).toBe(0)
    expect((await listDevices()).map(({ id, pending }) => [id, pending])).toEqual([[ID, true], [OTHER, undefined]])
    expect(await pairDevice(device('AA:BB:CC:DD:EE:03'))).toBe(false)
  })

  it('is not closed by a device that was accepted before', async () => {
    await pair()
    await acceptDevice(ID)
    await setPairing(true)
    expect(await acceptDevice(ID)).toBe(true)
    expect(await pairingUntil()).toBeGreaterThan(0)
    expect(await acceptDevice(OTHER)).toBe(false)
  })

  it('drops the device that has waited longest when a sixth one comes', async () => {
    const ids = [1, 2, 3, 4, 5, 6, 7].map(number => `AA:BB:CC:DD:EE:0${number}`)
    const listed = async () => (await listDevices()).map(({ id }) => id)
    // accepted ones do not count, and one of an older version keeps its settings
    const accepted = { name: '', playlist: null, apiKey: 'key', added: '' }
    const older = { name: 'Hall', playlist: 'p', cloudKey: 'cloud', added: '2026-01-01T00:00:00.000Z' }
    await storage.setItem('devices.json', { [ids[1]!]: older, 'AA:BB:CC:DD:EE:FF': accepted })
    for (const id of ids.slice(0, 5)) await pair(id)
    await addLogs(ids[0]!, [{ message: 'hello' }])
    await pair(ids[5])
    expect(await listed()).toEqual(['AA:BB:CC:DD:EE:FF', ...ids.slice(1, 6)])
    expect(await stored('logs')).toEqual({})
    await pair(ids[6])
    expect(await findDevice(ids[1]!)).toEqual(older)
    expect(await findDevice('AA:BB:CC:DD:EE:FF')).toEqual(accepted)
    expect((await listDevices()).filter(({ pending }) => pending).map(({ id }) => id)).toEqual(ids.slice(2))
  })

  it('refuses a device that has a key, and stays open for a new one', async () => {
    await pair()
    expect(await pair()).toBe(false)
    expect(await pairDevice(device(OTHER))).toHaveProperty('apiKey')
  })

  it('gives a key to a device of an older version that has none, to be accepted', async () => {
    await storage.setItem('devices.json', { [ID]: { name: 'Hall', playlist: 'p', cloudKey: 'cloud', added: '' } })
    expect(await pair()).toHaveProperty('apiKey')
    expect(await findDevice(ID)).toMatchObject({ name: 'Hall', playlist: 'p', cloudKey: 'cloud', pending: true })
  })

  it('lists devices without their keys', async () => {
    await pair()
    await updateDevice(ID, { cloudKey: 'cloud' }, [])
    const [listed] = await listDevices()
    expect(listed).toMatchObject({ id: ID, hasCloudKey: true })
    expect(listed).not.toHaveProperty('apiKey')
    expect(listed).not.toHaveProperty('cloudKey')
  })

  it('closes by itself', async () => {
    vi.useFakeTimers()
    await setPairing(true)
    vi.advanceTimersByTime(15 * 60 * 1000)
    expect(await pairDevice(device())).toBe(false)
  })
})

describe('ids', () => {
  it('are MAC addresses', async () => {
    expect(isDeviceId(ID)).toBe(true)
    for (const id of ['__proto__', 'constructor', '', undefined, ID.toLowerCase(), `${ID}:03`]) expect(isDeviceId(id)).toBe(false)
  })

  it('cannot reach the prototype of an object', async () => {
    expect(await findDevice('__proto__')).toBeUndefined()
    expect(await updateDevice('__proto__', { name: 'polluted' }, [])).toBe('unknown-device')
    expect(await removeDevice('constructor')).toBe(false)
    expect(({} as { name?: string }).name).toBeUndefined()
  })
})

describe('updateDevice', () => {
  it('only takes a playlist that exists', async () => {
    await pair()
    expect(await updateDevice(ID, { playlist: 'gone', name: 'Hall' }, ['p'])).toBe('unknown-playlist')
    expect(await findDevice(ID)).toMatchObject({ name: '', playlist: null })
    expect(await updateDevice(ID, { playlist: 'p', name: 'Hall' }, ['p'])).toBe('updated')
    expect(await findDevice(ID)).toMatchObject({ name: 'Hall', playlist: 'p' })
  })

  it('refuses what is too long instead of cutting it', async () => {
    await pair()
    expect(await updateDevice(ID, { name: 'n'.repeat(61) }, [])).toBe('long-name')
    expect(await updateDevice(ID, { name: 'Hall', cloudKey: 'k'.repeat(201) }, [])).toBe('long-key')
    expect(await findDevice(ID)).toMatchObject({ name: '' })
    expect(await updateDevice(ID, { name: 'n'.repeat(60), cloudKey: 'k'.repeat(200) }, [])).toBe('updated')
    expect(await findDevice(ID)).toMatchObject({ name: 'n'.repeat(60), cloudKey: 'k'.repeat(200) })
  })
})

describe('what a device sends', () => {
  it('has its long headers cut', async () => {
    await pair()
    await noteDevice(device(ID, { model: 'm'.repeat(5000), firmwareVersion: '1'.repeat(5000) }), 'welcome')
    const { status } = (await listDevices())[0]!
    expect(status).toMatchObject({ model: 'm'.repeat(64), firmware: '1'.repeat(64), showing: 'welcome' })
  })

  it('has its logs cut, counted and checked', async () => {
    await pair()
    await addLogs(ID, [null, 'text', [], { message: 'x'.repeat(10000) }, { nested: { big: 'y'.repeat(10000) } }, { message: 'short', id: 1 }])
    const { logs } = (await listDevices())[0]!
    expect(logs).toHaveLength(3)
    expect(logs[0]!.entry).toEqual({ message: 'short', id: 1 })
    expect(JSON.stringify(logs).length).toBeLessThan(4500)

    for (let post = 0; post < 3; post++) await addLogs(ID, Array.from({ length: 100 }, () => ({ post })))
    const kept = (await listDevices())[0]!.logs.map(log => log.entry.post)
    expect(kept).toEqual([...Array(20).fill(2), ...Array(10).fill(1)])
  })

  it('is not kept for a device that is not paired', async () => {
    await addLogs(ID, [{ message: 'hello' }])
    await pair()
    expect((await listDevices())[0]!.logs).toEqual([])
  })
})

describe('position in a playlist', () => {
  it('goes on after the last entry, and starts over at the end', async () => {
    expect(await next(playlist('a', 'b', 'c'))).toBe('abc')
    await savePosition(ID, playlist('a', 'b', 'c'), 'a')
    expect(await next(playlist('a', 'b', 'c'))).toBe('bca')
    await savePosition(ID, playlist('a', 'b', 'c'), 'c')
    expect(await next(playlist('a', 'b', 'c'))).toBe('abc')
  })

  it('follows an entry that moved', async () => {
    await savePosition(ID, playlist('a', 'b', 'c'), 'a')
    expect(await next(playlist('b', 'a', 'c'))).toBe('cba')
  })

  it('skips nothing when the entry it was on is removed', async () => {
    await savePosition(ID, playlist('a', 'b', 'c'), 'a')
    expect(await next(playlist('b', 'c'))).toBe('bc')
    await savePosition(ID, playlist('a', 'b', 'c'), 'c')
    expect(await next(playlist('a', 'b'))).toBe('ab')
  })

  it('starts another playlist at its first entry', async () => {
    await savePosition(ID, playlist('a', 'b', 'c'), 'b')
    expect(await next({ ...playlist('a', 'b', 'c'), id: 'q' })).toBe('abc')
  })

  it('reads the index older versions saved', async () => {
    await storage.setItem('positions.json', { 'playlist:AABBCCDDEE01': 1 })
    expect(await next(playlist('a', 'b', 'c'))).toBe('cab')
  })

  it('is stored by playlist and entry', async () => {
    await savePosition(ID, playlist('a', 'b'), 'b')
    expect(await stored('positions'))
      .toEqual({ 'playlist:AABBCCDDEE01': { playlistId: 'p', itemId: 'b', index: 1 } })
  })
})

describe('calls at the same time', () => {
  const ids = [1, 2, 3, 4, 5].map(number => `AA:BB:CC:DD:EE:0${number}`)
  beforeEach(() => {
    storage = mountByos(slowDriver())
  })

  it('lose nothing of each other', async () => {
    await setPairing(true)
    const answers = await Promise.all([...ids, ...ids].map(id => pairDevice(device(id))))
    expect(answers.map(Boolean)).toEqual([...ids.map(() => true), ...ids.map(() => false)])

    const main = playlist('a', 'b', 'c')
    await Promise.all(ids.flatMap(id => [
      noteDevice(device(id), 'welcome'),
      updateDevice(id, { name: `Name of ${id}` }, []),
      savePosition(id, main, 'b'),
      addLogs(id, [{ message: 'first' }]),
      addLogs(id, [{ message: 'second' }]),
    ]))
    const devices = await listDevices()
    expect(devices.map(({ id }) => id)).toEqual(ids)
    for (const { id, name, status, logs } of devices) {
      expect(name).toBe(`Name of ${id}`)
      expect(status).toMatchObject({ showing: 'welcome' })
      expect(logs.map(({ entry }) => entry.message)).toEqual(['second', 'first'])
    }
    expect(Object.keys((await stored('positions'))!)).toHaveLength(5)
  })

  it('pair nobody once a device is accepted', async () => {
    await pair()
    const [accepted, late] = await Promise.all([acceptDevice(ID), pairDevice(device(OTHER))])
    expect([accepted, late]).toEqual([true, false])
    expect((await listDevices()).map(({ id, pending }) => [id, pending])).toEqual([[ID, undefined]])
  })

  it('do not bring a removed device back, or its logs', async () => {
    await pair()
    await Promise.all([addLogs(ID, [{ message: 'before' }]), removeDevice(ID), noteDevice(device(), 'welcome'), addLogs(ID, [{ message: 'after' }])])
    expect(await listDevices()).toEqual([])
    expect(await stored('logs')).toEqual({})
  })
})

describe('a storage error', () => {
  it('does not reach the device', async () => {
    const fail = () => {
      throw new Error('unreachable')
    }
    mountByos({ name: 'broken', hasItem: fail, getItem: fail, setItem: fail, removeItem: fail, getKeys: fail })
    expect(await pairDevice(device())).toBe(false)
    await noteDevice(device(), 'welcome')
    await addLogs(ID, [{ message: 'hello' }])
    await savePosition(ID, playlist('a'), 'a')
    expect(await next(playlist('a', 'b'))).toBe('ab')
    expect(console.error).toHaveBeenCalledTimes(5)
  })

  it('starts the playlist over when the positions cannot be read', async () => {
    await storage.setItem('positions.json', '{')
    expect(await next(playlist('a', 'b'))).toBe('ab')
  })
})
