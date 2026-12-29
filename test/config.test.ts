import type { Storage } from 'unstorage'
import { beforeEach, describe, expect, it } from 'vitest'
import { configProblem, readConfig, resolveItem, sanitizeConfig, writeConfig } from '../server/utils/byos/config'
import { mountByos, slowDriver } from './stubs/storage'

const files = ['weather', 'clock', 'custom']

let storage: Storage
beforeEach(() => {
  storage = mountByos()
})

describe('sanitizeConfig', () => {
  it('starts with an empty default playlist', () => {
    expect(sanitizeConfig(undefined, files)).toEqual({
      revision: 0,
      minutes: 5,
      screens: [],
      mashups: [],
      playlists: [{ id: 'default', name: 'Default', items: [] }],
      defaultPlaylist: 'default',
      connections: [],
    })
  })

  it('fills the settings of a screen from its form', () => {
    const { screens } = sanitizeConfig({
      screens: [
        { id: 'a', type: 'weather', name: ' Home ', settings: { city: 'Lyon', units: 'kelvin', extra: 1 } },
        { id: 'b', type: 'custom', settings: { anything: true } },
      ],
    }, files)
    expect(screens).toEqual([
      { id: 'a', type: 'weather', name: 'Home', settings: { city: 'Lyon', units: 'metric' } },
      { id: 'b', type: 'custom', name: 'custom', settings: {} },
    ])
  })

  it('drops what points at nothing', () => {
    const config = sanitizeConfig({
      screens: [
        { id: 'a', type: 'clock' },
        { id: 'a', type: 'clock' },
        { id: 'b', type: '' },
        { id: 'Not An Id', type: 'clock' },
      ],
      mashups: [
        { id: 'm', layout: '1Lx2R', parts: ['a', 'b', 'a', 'a'] },
        { id: 'n', layout: 'nope', parts: [] },
      ],
      playlists: [{
        id: 'p',
        name: 'Main',
        items: [
          { ref: 'screen:a', minutes: 0 },
          { ref: 'screen:b', minutes: 5 },
          { ref: 'mashup:m', minutes: null },
          { ref: 'mashup:n' },
          { ref: 'cloud', minutes: 12 },
        ],
      }],
    }, files)
    expect(config.screens.map(screen => screen.id)).toEqual(['a'])
    expect(config.mashups).toEqual([{ id: 'm', name: 'Mashup', layout: '1Lx2R', parts: ['a', '', 'a', 'a'] }])
    expect(config.playlists[0]!.items).toEqual([
      { id: 'item0', ref: 'screen:a', minutes: 1 },
      { id: 'item2', ref: 'mashup:m', minutes: null },
      { id: 'item4', ref: 'cloud', minutes: null },
    ])
  })

  it('keeps a screen that is not in the build, with its settings, and marks it', () => {
    const calendar = { id: 'c', type: 'calendar', name: 'Family', settings: { url: 'https://example.com/a.ics', days: 7 } }
    const input = {
      screens: [calendar, { id: 'p', type: '__proto__' }],
      mashups: [{ id: 'm', layout: '1Lx1R', parts: ['c', ''] }],
      playlists: [{ id: 'p1', items: [{ id: 'one', ref: 'screen:c' }] }],
    }
    const config = sanitizeConfig(input, files)
    expect(config.screens[0]).toEqual({ ...calendar, unavailable: true })
    expect(config.playlists[0]!.items).toEqual([{ id: 'one', ref: 'screen:c', minutes: null }])
    expect(resolveItem(config, 'screen:c')).toBeNull()
    expect(resolveItem(config, 'mashup:m')).toMatchObject({ parts: [null, null] })
    // its file is back
    expect(sanitizeConfig(config, [...files, 'calendar']).screens[0]).not.toHaveProperty('unavailable')
  })

  it('keeps the parts a smaller layout has no room for, and does not draw them', () => {
    const screens = ['a', 'b', 'c', 'd'].map(id => ({ id, type: 'clock' }))
    const config = sanitizeConfig({ screens, mashups: [{ id: 'm', layout: '1Lx1R', parts: ['a', 'b', 'c', 'd'] }] }, files)
    expect(config.mashups[0]!.parts).toEqual(['a', 'b', 'c', 'd'])
    expect(resolveItem(config, 'mashup:m')).toMatchObject({ parts: [{ type: 'clock' }, { type: 'clock' }] })
  })

  it('gives entries without a usable id one that is unique and stays the same', () => {
    const items = [{ ref: 'cloud' }, { id: 'item0', ref: 'cloud' }, { id: 'x', ref: 'cloud' }, { id: 'x', ref: 'cloud' }]
    const ids = () => sanitizeConfig({ playlists: [{ id: 'p', items }] }, files).playlists[0]!.items.map(item => item.id)
    expect(ids()).toEqual(['item1', 'item0', 'x', 'item3'])
    expect(ids()).toEqual(ids())
  })

  it('keeps the default playlist, or takes the first', () => {
    const playlists = [{ id: 'a', items: [] }, { id: 'b', items: [] }]
    expect(sanitizeConfig({ playlists, defaultPlaylist: 'b' }, files).defaultPlaylist).toBe('b')
    expect(sanitizeConfig({ playlists, defaultPlaylist: 'gone' }, files).defaultPlaylist).toBe('a')
  })
})

describe('resolveItem', () => {
  const config = sanitizeConfig({
    screens: [{ id: 'a', type: 'clock' }],
    mashups: [{ id: 'm', layout: '1Lx1R', parts: ['a'] }],
  }, files)

  it('finds a screen and a mashup', () => {
    expect(resolveItem(config, 'screen:a')).toMatchObject({ kind: 'screen', type: 'clock' })
    expect(resolveItem(config, 'mashup:m')).toMatchObject({ kind: 'mashup', layout: '1Lx1R', parts: [{ type: 'clock' }, null] })
  })

  it('answers null for what is gone', () => {
    expect(resolveItem(config, 'screen:zzz')).toBeNull()
    expect(resolveItem(config, 'cloud')).toBeNull()
  })
})

describe('configProblem', () => {
  const valid = sanitizeConfig({}, files)

  it('accepts what the server sent', () => {
    expect(configProblem(valid)).toBeUndefined()
  })

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['a list', []],
    ['a text', 'config'],
    ['an empty object', {}],
    ['no revision', { ...valid, revision: undefined }],
    ['no minutes', { ...valid, minutes: null }],
    ['screens that are not a list', { ...valid, screens: {} }],
    ['a mashup that is not an object', { ...valid, mashups: [null] }],
    ['a screen without an id', { ...valid, screens: [{ type: 'clock' }] }],
    ['a playlist without items', { ...valid, playlists: [{ id: 'a' }] }],
  ])('refuses %s', (_name, input) => {
    expect(configProblem(input)).toBeTypeOf('string')
  })

  const items = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `i${index}`, ref: 'cloud' }))
  it.each([
    ['a name', { mashups: [{ id: 'm', name: 'n'.repeat(61) }] }, 'longer than 60'],
    ['an address', { screens: [{ id: 'a', type: 'rss', name: 'News', settings: { url: 'u'.repeat(501) } }] }, '"Feed address" of the screen "News" is longer than 500'],
    ['a text', { screens: [{ id: 'a', type: 'note', settings: { text: 't'.repeat(2001) } }] }, '"Text" of the screen "note" is longer than 2000'],
    ['a setting without a form', { screens: [{ id: 'a', type: 'gone', settings: { key: 't'.repeat(2001) } }] }, '"key" of the screen "gone"'],
    ['a list', { screens: items(201) }, '200 screens at most'],
    ['a playlist', { playlists: [{ id: 'p', items: items(101) }] }, '100 entries at most'],
  ])('refuses %s that would be cut', (_name, input, message) => {
    expect(configProblem({ ...valid, ...input })).toContain(message)
  })

  it('accepts what is as long as it can be', () => {
    const screens = [
      { id: 'a', type: 'note', name: 'n'.repeat(60), settings: { title: 't'.repeat(500), text: 't'.repeat(2000) } },
      { id: 'b', type: 'x'.repeat(64) },
    ]
    const config = { ...valid, screens, playlists: [{ id: 'p', items: items(100) }] }
    expect(configProblem(config)).toBeUndefined()
    expect(configProblem(sanitizeConfig(config, files))).toBeUndefined()
  })
})

describe('writeConfig', () => {
  it('counts the saves and refuses one that is based on an older revision', async () => {
    const first = await readConfig(files)
    expect(await writeConfig(files, { ...first, minutes: 10 })).toMatchObject({ saved: true, config: { revision: 1, minutes: 10 } })
    expect(await writeConfig(files, { ...first, minutes: 20 })).toMatchObject({ saved: false, config: { revision: 1, minutes: 10 } })
    expect(await readConfig(files)).toMatchObject({ revision: 1, minutes: 10 })
  })

  it('saves one of those sent at the same time', async () => {
    mountByos(slowDriver())
    const first = await readConfig(files)
    const writes = await Promise.all([10, 20, 30].map(minutes => writeConfig(files, { ...first, minutes })))
    expect(writes.map(({ saved }) => saved)).toEqual([true, false, false])
    expect(await readConfig(files)).toMatchObject({ revision: 1, minutes: 10 })
  })

  it('writes the version of the file', async () => {
    await writeConfig(files, await readConfig(files))
    expect(await storage.getItem('config.json')).toMatchObject({ version: 1, revision: 1 })
  })
})

describe('readConfig', () => {
  const write = (value: object) => storage.setItem('config.json', value)

  it('reads a config from before the version, revision and ids', async () => {
    await write({ minutes: 7, screens: [{ id: 'a', type: 'clock' }], playlists: [{ id: 'p', name: 'Main', items: [{ ref: 'screen:a', minutes: 3 }] }] })
    expect(await readConfig(files)).toMatchObject({
      revision: 0,
      minutes: 7,
      defaultPlaylist: 'p',
      playlists: [{ items: [{ id: 'item0', ref: 'screen:a', minutes: 3 }] }],
    })
  })

  it('refuses a config of a newer version', async () => {
    await write({ version: 99 })
    await expect(readConfig(files)).rejects.toThrow('version 99')
  })
})
