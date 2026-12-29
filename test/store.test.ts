import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Storage } from 'unstorage'
import fsLite from 'unstorage/drivers/fs-lite'
import memory from 'unstorage/drivers/memory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readConfig } from '../server/utils/byos/config'
import { isDeviceKey, listDevices, readDevices, upcomingItems } from '../server/utils/byos/devices'
import { BlockedFileError, changeStore, dismissNotices, listNotices, readStore, startOver, writeStore } from '../server/utils/byos/store'
import { mountByos } from './stubs/storage'

const DAMAGED = ['{"a": 1', '', 'null', '[]', '1', 'true']

let storage: Storage
beforeEach(() => {
  storage = mountByos()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
})

const read = () => readStore('config', { fallback: true })
const text = (key: string) => storage.getItem(key, { type: 'text' })
const keys = async () => (await storage.getKeys()).sort()

describe('readStore', () => {
  it('answers the fallback when there is no file', async () => {
    expect(await readStore('config', { a: 1 })).toEqual({ a: 1 })
    expect(await keys()).toEqual([])
  })

  it.each(DAMAGED)('restores the backup of a file that holds %j', async (content) => {
    await storage.setItem('config.json', content)
    await storage.setItem('config.json.bak', '{"a":0}')
    expect(await Promise.all([read(), read()])).toEqual([{ a: 0 }, { a: 0 }])
    expect(console.error).toHaveBeenCalledTimes(1)
    const [live, backup, aside, ...others] = await keys()
    expect([live, backup, others]).toEqual(['config.json', 'config.json.bak', ['notices.json']])
    expect(aside).toMatch(/^config\.json\.corrupt-\d+$/)
    expect(await text(aside!)).toBe(content)
    expect(await text('config.json')).toBe('{"a":0}')
    expect(await listNotices()).toEqual([{ file: 'config', restored: true, at: expect.stringMatching(/^\d{4}-.+Z$/) }])
  })

  it.each([undefined, ...DAMAGED])('refuses a damaged file whose backup holds %j, on each read', async (backup) => {
    await storage.setItem('config.json', '{"a": 1')
    if (backup !== undefined) await storage.setItem('config.json.bak', backup)
    await expect(read()).rejects.toThrow(BlockedFileError)
    // the file is gone now, which is not the same as one that never was
    await expect(read()).rejects.toThrow(BlockedFileError)
    const [aside, ...others] = await keys()
    expect(aside).toMatch(/^config\.json\.corrupt-\d+$/)
    expect(others).toEqual(backup === undefined ? [] : [`${aside}.bak`])
    expect(await text(aside!)).toBe('{"a": 1')
    expect(await listNotices()).toEqual([{ file: 'config', restored: false, at: expect.stringMatching(/^\d{4}-.+Z$/) }])
    // no other file is concerned
    expect(await readStore('logs', {})).toEqual({})
  })
})

describe('an error of the storage', () => {
  const failing = (method: 'getItem' | 'setItem' | 'removeItem' | 'getKeys', matches: (key: string) => boolean = () => true) => {
    const driver = memory()
    const run = driver[method] as (key: string, ...rest: unknown[]) => unknown
    const broken = { on: false }
    storage = mountByos({
      ...driver,
      [method]: (key: string, ...rest: unknown[]) => {
        if (broken.on && matches(key)) throw new Error('unreachable')
        return run(key, ...rest)
      },
    })
    return broken
  }

  it.each(['config.json', 'config.json.bak'])('is not a damaged file: %s that cannot be read changes nothing', async (key) => {
    const broken = failing('getItem', read => read === key)
    await storage.setItem('config.json', key.endsWith('.bak') ? '{' : '{"a":1}')
    await storage.setItem('config.json.bak', '{"a":0}')
    broken.on = true
    await expect(read()).rejects.toThrow(`${key} cannot be read`)
    await expect(read()).rejects.not.toThrow(BlockedFileError)
    await expect(changeStore('config', {}, (_value, save) => save({ a: 2 }))).rejects.toThrow('cannot be read')
    expect(await keys()).toEqual(['config.json', 'config.json.bak'])
    expect(await listNotices()).toEqual([])
  })

  it('does not start a file empty when nothing says whether it is blocked', async () => {
    failing('getKeys').on = true
    await expect(read()).rejects.toThrow('unreachable')
  })

  it.each(['setItem', 'removeItem'] as const)('leaves a damaged file where it is when %s fails', async (method) => {
    const broken = failing(method)
    await storage.setItem('config.json', '{')
    broken.on = true
    await expect(read()).rejects.toThrow('could not be set aside')
    expect(await text('config.json')).toBe('{')
    broken.on = false
    await expect(read()).rejects.toThrow(BlockedFileError)
  })

  it('leaves no copy behind when a file cannot be removed, which the file driver does not say', async () => {
    const removed: string[] = []
    const driver = memory()
    storage = mountByos({
      ...driver,
      removeItem: (key, options) => {
        removed.push(key)
        if (key !== 'config.json') return driver.removeItem!(key, options)
      },
    })
    await storage.setItem('config.json', '{')
    await expect(read()).rejects.toThrow('could not be set aside')
    expect(removed).toHaveLength(2)
    expect(await keys()).toEqual(['config.json'])
  })

  it('does not stop the calls that come after it', async () => {
    const broken = failing('getItem')
    broken.on = true
    const first = read()
    const second = writeStore('config', { a: 1 })
    await expect(first).rejects.toThrow()
    await expect(second).rejects.toThrow()
    broken.on = false
    await writeStore('config', { a: 2 })
    expect(await read()).toEqual({ a: 2 })
  })
})

describe('a blocked file', () => {
  beforeEach(async () => {
    await storage.setItem('config.json', '{')
    await expect(read()).rejects.toThrow(BlockedFileError)
  })

  it('starts over when the admin says so, and only then', async () => {
    await dismissNotices()
    expect(await listNotices()).toHaveLength(1)
    await expect(read()).rejects.toThrow(BlockedFileError)
    expect(await startOver('config')).toBe(true)
    expect(await read()).toEqual({})
    expect(await listNotices()).toEqual([])
    expect(await keys()).toHaveLength(2)
  })

  it('works again once it is restored by hand', async () => {
    await storage.setItem('config.json', '{"a":1}')
    expect(await read()).toEqual({ a: 1 })
    expect(await listNotices()).toEqual([])
  })

  it('is the only one that can start over', async () => {
    await writeStore('devices', { a: 1 })
    for (const name of ['devices', 'logs', '../config', '__proto__', '']) expect(await startOver(name), name).toBe(false)
    expect(await readStore('devices', {})).toEqual({ a: 1 })
  })
})

describe('notices', () => {
  const damage = async (name: string) => {
    await storage.setItem(`${name}.json`, '{')
    await storage.setItem(`${name}.json.bak`, '{}')
    await readStore(name, {})
  }

  it('stay until they are dismissed, one for each file', async () => {
    for (const name of ['config', 'devices', 'config']) await damage(name)
    expect((await listNotices()).map(({ file }) => file)).toEqual(['devices', 'config'])
    await dismissNotices()
    await dismissNotices()
    expect(await listNotices()).toEqual([])
  })

  it('are all kept when files are damaged at the same time', async () => {
    await Promise.all(['config', 'devices', 'logs'].map(damage))
    expect((await listNotices()).map(({ file }) => file).sort()).toEqual(['config', 'devices', 'logs'])
  })

  it.each(['{', 'null', '{"restored":[null]}', '{"restored":1}'])('are started again when their file holds %j', async (content) => {
    await storage.setItem('notices.json', content)
    expect(await listNotices()).toEqual([])
    await damage('config')
    expect(await listNotices()).toHaveLength(1)
  })

  it('that cannot be saved do not stop the call', async () => {
    const driver = memory()
    storage = mountByos({
      ...driver,
      setItem: (key, ...rest) => {
        if (key === 'notices.json') throw new Error('full')
        return driver.setItem!(key, ...rest)
      },
    })
    await damage('config')
    expect(await listNotices()).toEqual([])
  })
})

describe('changes', () => {
  it('keep the previous file', async () => {
    await writeStore('config', { a: 1 })
    await writeStore('config', { a: 2 })
    expect(await read()).toEqual({ a: 2 })
    expect(JSON.parse((await text('config.json.bak'))!)).toEqual({ a: 1 })
    await changeStore('config', {}, (value, save) => save({ ...value, b: 3 }))
    expect(await read()).toEqual({ a: 2, b: 3 })
    expect(JSON.parse((await text('config.json.bak'))!)).toEqual({ a: 2 })
    expect(await keys()).toEqual(['config.json', 'config.json.bak'])
  })

  it('leave the file as it is when they save nothing', async () => {
    await writeStore('config', { a: 1 })
    expect(await changeStore('config', {}, () => 'nothing')).toBe('nothing')
    expect(await keys()).toEqual(['config.json'])
  })
})

describe('the default driver, in a data directory', () => {
  const ID = 'AA:BB:CC:DD:EE:01'
  let dataDir: string
  beforeEach(() => {
    dataDir = mkdtempSync(join(tmpdir(), 'byos-'))
    mountByos(fsLite({ base: dataDir, atomic: true }))
  })
  afterEach(() => rmSync(dataDir, { recursive: true, force: true }))

  it('reads the files of the versions that wrote them without unstorage', async () => {
    const write = (name: string, value: object) => writeFileSync(join(dataDir, name), JSON.stringify(value, null, 2))
    const at = '2026-01-01T00:00:00.000Z'
    writeFileSync(join(dataDir, 'app-secret'), 'x'.repeat(43))
    write('config.json', {
      version: 1,
      revision: 7,
      minutes: 9,
      screens: [{ id: 'a', type: 'note', name: 'Été', settings: { text: 'base64:not' } }],
      mashups: [],
      playlists: [{ id: 'p', name: 'Main', items: [{ id: 'i', ref: 'screen:a', minutes: null }, { id: 'j', ref: 'cloud', minutes: null }] }],
      defaultPlaylist: 'p',
    })
    write('devices.json', { [ID]: { name: 'Hall', playlist: 'p', added: at, apiKey: 'key' } })
    write('logs.json', { [ID]: [{ at, entry: { message: 'hello' } }] })
    write('positions.json', { 'playlist:AABBCCDDEE01': { playlistId: 'p', itemId: 'i', index: 0 } })
    write('notices.json', { restored: [{ file: 'devices', at }] })
    writeFileSync(join(dataDir, 'pairing.json.corrupt-1700000000000'), '{')

    const config = await readConfig(['note'])
    expect(config).toMatchObject({ revision: 7, minutes: 9, screens: [{ name: 'Été', settings: { text: 'base64:not' } }] })
    expect(await listDevices()).toMatchObject([{ id: ID, name: 'Hall', logs: [{ at, entry: { message: 'hello' } }] }])
    expect(isDeviceKey(await readDevices(), ID, 'key')).toBe(true)
    expect((await upcomingItems(ID, config.playlists[0]!)).map(({ id }) => id)).toEqual(['j', 'i'])
    expect(await listNotices()).toEqual([
      { file: 'pairing', restored: false, at: '2023-11-14T22:13:20.000Z' },
      { file: 'devices', restored: true, at },
    ])
    await expect(readStore('pairing', {})).rejects.toThrow(BlockedFileError)
  })

  it('writes the same files, and no other', async () => {
    await writeStore('config', { a: 1 })
    await writeStore('config', { a: 2 })
    expect(readdirSync(dataDir).sort()).toEqual(['config.json', 'config.json.bak'])
    expect(readFileSync(join(dataDir, 'config.json'), 'utf8')).toBe('{\n  "a": 2\n}')

    writeFileSync(join(dataDir, 'config.json'), '{')
    writeFileSync(join(dataDir, 'config.json.bak'), '{')
    await expect(read()).rejects.toThrow(BlockedFileError)
    expect(readdirSync(dataDir)).toEqual([expect.stringMatching(/^config\.json\.corrupt-\d{13}$/), expect.stringMatching(/^config\.json\.corrupt-\d{13}\.bak$/)])
  })

  it('refuses what is not a directory, without taking it for an empty one', async () => {
    const file = join(dataDir, 'file')
    writeFileSync(file, '')
    mountByos(fsLite({ base: file, atomic: true }))
    await expect(writeStore('config', { a: 1 })).rejects.toThrow()
    await expect(read()).rejects.toThrow()
  })
})
