import { CLOUD_REF, MAX_NAME_LENGTH, isId, isMashupLayout, mashupRef, mashupSlots, maxTextLength, screenRef } from '#shared/byos'
import type { Config, Mashup, MashupLayoutName, Playlist, PlaylistItem, PlaylistRef, ScreenInstance, ScreenSettings, ScreenType, SettingValue } from '#shared/byos'
import { SCREEN_TYPES } from '#shared/screens'
import { changeJson, readJson } from './store'

export interface ResolvedScreen { type: string, settings: ScreenSettings }
export type ResolvedItem
  = | ({ kind: 'screen' } & ResolvedScreen)
    | { kind: 'mashup', layout: MashupLayoutName, parts: Array<ResolvedScreen | null> }

export interface ConfigWrite {
  /** Whether the input was saved. It is not when another save came first. */
  saved: boolean
  /** The config as it is now in the storage. */
  config: Config
}

type Fields = Record<string, unknown>

const EMPTY: Config = {
  revision: 0,
  minutes: 5,
  screens: [],
  mashups: [],
  playlists: [{ id: 'default', name: 'Default', items: [] }],
  defaultPlaylist: 'default',
}

const MAX_TYPE_LENGTH = 64
const MAX_ENTRIES = { screens: 200, mashups: 100, playlists: 50 }
const MAX_PLAYLIST_ITEMS = 100

// Step `n` turns a file of version `n` into version `n + 1`.
// Version 0 had no `version`: `sanitizeConfig()` fills in all it lacked.
const MIGRATIONS: Array<(stored: Fields) => Fields> = [stored => stored]
const CONFIG_VERSION = MIGRATIONS.length

/**
 * A config that is safe to save and to render, whatever was sent. A screen whose file is not in the build is kept
 * and marked, playlist entries and mashup parts that point at something that is gone are dropped.
 */
export function sanitizeConfig(input: unknown, files: string[]): Config {
  const given = record(input)
  const ids = new Set<string>()
  const fresh = (id: unknown): id is string => isId(id) && !ids.has(id) && Boolean(ids.add(id))

  const screens = list(given.screens, MAX_ENTRIES.screens).flatMap((value): ScreenInstance | [] => {
    const screen = record(value)
    const type = text(screen.type, MAX_TYPE_LENGTH)
    if (!type || !fresh(screen.id)) return []
    const available = files.includes(type)
    return {
      id: screen.id,
      type,
      name: text(screen.name) || text(screenType(type)?.label || type),
      settings: available ? screenSettings(screenType(type), screen.settings) : keptSettings(screen.settings),
      ...(available ? {} : { unavailable: true }),
    }
  })
  const screenIds = screens.map(screen => screen.id)

  const mashups = list(given.mashups, MAX_ENTRIES.mashups).flatMap((value): Mashup | [] => {
    const mashup = record(value)
    if (!fresh(mashup.id) || !isMashupLayout(mashup.layout)) return []
    const parts = list(mashup.parts, 4)
    const count = Math.max(parts.length, mashupSlots(mashup.layout).length)
    return {
      id: mashup.id,
      name: text(mashup.name) || 'Mashup',
      layout: mashup.layout,
      parts: Array.from({ length: count }, (_, index) => (screenIds.includes(parts[index] as string) ? (parts[index] as string) : '')),
    }
  })

  const refs = new Set<unknown>([CLOUD_REF, ...screenIds.map(screenRef), ...mashups.map(mashup => mashupRef(mashup.id))])
  const found = list(given.playlists, MAX_ENTRIES.playlists).flatMap((value): Playlist | [] => {
    const playlist = record(value)
    if (!fresh(playlist.id)) return []
    return { id: playlist.id, name: text(playlist.name) || 'Playlist', items: playlistItems(playlist.items, refs) }
  })
  const playlists = found.length ? found : structuredClone(EMPTY.playlists)

  return {
    revision: Number.isSafeInteger(given.revision) ? Math.max(0, given.revision as number) : 0,
    minutes: minutes(given.minutes) ?? EMPTY.minutes,
    screens,
    mashups,
    playlists,
    defaultPlaylist: playlists.find(playlist => playlist.id === given.defaultPlaylist)?.id ?? playlists[0]!.id,
  }
}

/**
 * What is wrong with a config sent to be saved, or `undefined` when it can be: its shape, or what is too long to be
 * kept whole.
 */
export function configProblem(input: unknown): string | undefined {
  if (!isRecord(input)) return 'The config has to be a JSON object'
  if (!Number.isSafeInteger(input.revision)) return '`revision` has to be the one the config was read with'
  if (typeof input.minutes !== 'number') return '`minutes` has to be a number'
  for (const [key, max] of Object.entries(MAX_ENTRIES)) {
    const entries = input[key]
    if (!Array.isArray(entries) || !entries.every(entry => isRecord(entry) && isId(entry.id))) {
      return `\`${key}\` has to be a list of objects with an \`id\``
    }
    if (entries.length > max) return `There can be ${max} ${key} at most`
    const long = entries.find(({ name }) => typeof name === 'string' && name.trim().length > MAX_NAME_LENGTH)
    if (long) return `The name "${long.name.slice(0, 20)}…" is longer than ${MAX_NAME_LENGTH} characters`
  }
  if (!(input.playlists as Fields[]).every(playlist => Array.isArray(playlist.items) && playlist.items.every(isRecord))) {
    return 'The `items` of a playlist have to be a list of objects'
  }
  if ((input.playlists as Playlist[]).some(playlist => playlist.items.length > MAX_PLAYLIST_ITEMS)) {
    return `A playlist can have ${MAX_PLAYLIST_ITEMS} entries at most`
  }
  return (input.screens as Fields[]).map(settingsProblem).find(Boolean)
}

/** The saved config, brought to the current version. */
export async function readConfig(files: string[]) {
  return parseConfig(await readJson<Fields>('config', { ...EMPTY }), files)
}

/** Saves a config that is based on the current revision. A stale one is not saved. */
export function writeConfig(files: string[], input: unknown): Promise<ConfigWrite> {
  return changeJson<Fields, ConfigWrite>('config', { ...EMPTY }, async (stored, save) => {
    const current = parseConfig(stored, files)
    const config = sanitizeConfig(input, files)
    if (config.revision !== current.revision) return { saved: false, config: current }
    config.revision++
    await save({ version: CONFIG_VERSION, ...config })
    return { saved: true, config }
  })
}

/** The settings a screen gets: every field of its form, with its default when the value is missing or of another kind. */
export function screenSettings(type: ScreenType | undefined, input: unknown): ScreenSettings {
  const given = record(input)
  const settings: ScreenSettings = {}
  for (const field of type?.fields || []) {
    const value = given[field.key]
    if (field.type === 'toggle') settings[field.key] = typeof value === 'boolean' ? value : field.default
    else if (field.type === 'number') {
      const number = typeof value === 'number' && Number.isFinite(value) ? value : Number(field.default)
      settings[field.key] = Math.min(field.max ?? Infinity, Math.max(field.min ?? -Infinity, number))
    }
    else if (field.type === 'select') {
      settings[field.key] = field.options?.some(option => option.value === value) ? (value as string) : field.default
    }
    else settings[field.key] = typeof value === 'string' ? value.slice(0, maxTextLength(field.type)) : field.default
  }
  return settings
}

/** What a playlist ref draws now, for the `byos` screen. `null` when it is gone or its file is not in the build. */
export function resolveItem(config: Config, ref: string): ResolvedItem | null {
  const screen = (id: string): ResolvedScreen | null => {
    const found = config.screens.find(screen => screen.id === id)
    return found && !found.unavailable ? { type: found.type, settings: found.settings } : null
  }
  const [kind, id = ''] = ref.split(':')
  if (kind === 'screen') {
    const found = screen(id)
    return found && { kind: 'screen', ...found }
  }
  const mashup = kind === 'mashup' && config.mashups.find(mashup => mashup.id === id)
  return mashup ? { kind: 'mashup', layout: mashup.layout, parts: mashupSlots(mashup.layout).map((_, index) => screen(mashup.parts[index]!)) } : null
}

/** The form of a file of `screens/`, when it has one. */
export function screenType(name: string): ScreenType | undefined {
  return Object.hasOwn(SCREEN_TYPES, name) ? SCREEN_TYPES[name] : undefined
}

function parseConfig(stored: Fields, files: string[]) {
  const version = Number(stored.version ?? 0)
  // an older build would drop what it does not know on the next save
  if (version > CONFIG_VERSION) throw new Error(`config.json has version ${version}, this build reads up to ${CONFIG_VERSION}`)
  for (const migrate of MIGRATIONS.slice(version)) stored = migrate(stored)
  return sanitizeConfig(stored, files)
}

function playlistItems(input: unknown, refs: Set<unknown>): PlaylistItem[] {
  const entries = list(input, MAX_PLAYLIST_ITEMS).map(record)
  const given = new Set(entries.map(entry => entry.id))
  const used = new Set<string>()
  return entries.flatMap((entry, index): PlaylistItem | [] => {
    if (!refs.has(entry.ref)) return []
    let id = entry.id
    if (!isId(id) || used.has(id)) {
      // the same on each read: a config from before the ids is only written on the next save
      let number = index
      do id = `item${number++}`
      while (given.has(id) || used.has(id as string))
    }
    used.add(id as string)
    const ref = entry.ref as PlaylistRef
    return { id: id as string, ref, minutes: ref === CLOUD_REF ? null : minutes(entry.minutes) }
  })
}

/** Settings of a screen whose form is not known: kept as they are, for when its file is back. */
function keptSettings(input: unknown): ScreenSettings {
  const entries = Object.entries(record(input)).slice(0, 50).flatMap(([key, value]): Array<[string, SettingValue]> => {
    if (typeof value === 'string') return [[key, value.slice(0, maxTextLength())]]
    return typeof value === 'number' || typeof value === 'boolean' ? [[key, value]] : []
  })
  return Object.fromEntries(entries)
}

function settingsProblem(screen: Fields): string | undefined {
  const type = String(screen.type)
  if (type.length > MAX_TYPE_LENGTH) return `The \`type\` of a screen is longer than ${MAX_TYPE_LENGTH} characters`
  for (const [key, value] of Object.entries(record(screen.settings))) {
    const field = screenType(type)?.fields.find(field => field.key === key)
    const max = maxTextLength(field?.type)
    if (typeof value === 'string' && value.length > max) {
      return `"${field?.label || key}" of the screen "${text(screen.name) || type}" is longer than ${max} characters`
    }
  }
}

function text(value: unknown, max = MAX_NAME_LENGTH) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function list(value: unknown, max: number): unknown[] {
  return Array.isArray(value) ? value.slice(0, max) : []
}

function isRecord(value: unknown): value is Fields {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function record(value: unknown): Fields {
  return isRecord(value) ? value : {}
}

function minutes(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(24 * 60, Math.max(1, Math.round(value))) : null
}
