import { useAppConfig, useRuntimeConfig } from 'nuxt/server'
import { CLOUD_REF, ENV_CONNECTION, MAX_NAME_LENGTH, isId, isMashupLayout, mashupRef, mashupSlots, maskSecrets, maxTextLength, movedAddress, screenRef } from '#byos'
import type { ByosConfig, Config, Connection, ConnectionType, Mashup, MashupLayoutName, Playlist, PlaylistItem, PlaylistRef, SavedConnection, ScreenField, ScreenInstance, ScreenSettings, ScreenType, SettingValue } from '#byos'
import { SCREEN_TYPES } from '../../../shared/screens'
import { changeStore, readStore } from './store'

/** The props of a screen: its settings, with the connections themselves in place of their ids. */
export type ScreenProps = Record<string, SettingValue | Connection | null>
export interface ResolvedScreen { type: string, settings: ScreenProps }
type ResolvedItem
  = | ({ kind: 'screen' } & ResolvedScreen)
    | { kind: 'mashup', layout: MashupLayoutName, parts: Array<ResolvedScreen | null> }

interface ConfigWrite {
  /** Whether the input was saved. It is not when another save came first, or when there is a `problem`. */
  saved: boolean
  /** Why the input is refused, such as a saved password that cannot be used for it. */
  problem?: string
  /** The config as it is now in the storage. */
  config: Config
}

/** A config as `sanitizeConfig()` answers it. */
interface SafeConfig extends Config { connections: SavedConnection[] }

type Fields = Record<string, unknown>
/** A form, and what was saved for it. */
interface SavedForm { settings: ScreenSettings, unavailable?: true }

const EMPTY: Config = {
  revision: 0,
  minutes: 5,
  screens: [],
  mashups: [],
  playlists: [{ id: 'default', name: 'Default', items: [] }],
  defaultPlaylist: 'default',
}

export const MAX_TYPE_LENGTH = 64
export const MAX_ENTRIES = { screens: 200, mashups: 100, playlists: 50, connections: 50 }
export const MAX_PLAYLIST_ITEMS = 100

// Step `n` turns a file of version `n` into version `n + 1`.
// Version 0 had no `version`: `sanitizeConfig()` fills in all it lacked.
const MIGRATIONS: Array<(stored: Fields) => Fields> = [stored => stored]
export const CONFIG_VERSION = MIGRATIONS.length

/**
 * A config that is safe to save and to render, whatever was sent. A screen whose file is not in the build is kept
 * and marked, as is a connection without its form. Playlist entries and mashup parts that point at nothing are dropped.
 */
export function sanitizeConfig(input: unknown, files: string[]): SafeConfig {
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

  // last: an id that is taken twice stays with what older files have
  const connections = list(given.connections, MAX_ENTRIES.connections).flatMap((value): SavedConnection | [] => {
    const connection = record(value)
    const type = text(connection.type, MAX_TYPE_LENGTH)
    if (!type || connection.id === ENV_CONNECTION || !fresh(connection.id)) return []
    const form = connectionType(type)
    return {
      id: connection.id,
      type,
      name: text(connection.name) || text(form?.label || type),
      revision: Number.isSafeInteger(connection.revision) ? Math.max(1, connection.revision as number) : 1,
      settings: form ? screenSettings(form, connection.settings) : keptSettings(connection.settings),
      ...(form ? {} : { unavailable: true }),
    }
  })

  return {
    revision: Number.isSafeInteger(given.revision) ? Math.max(0, given.revision as number) : 0,
    minutes: minutes(given.minutes) ?? EMPTY.minutes,
    screens,
    mashups,
    playlists,
    defaultPlaylist: playlists.find(playlist => playlist.id === given.defaultPlaylist)?.id ?? playlists[0]!.id,
    connections,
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
    // a config from before the connections has none
    const entries = key === 'connections' && input[key] === undefined ? [] : input[key]
    if (!Array.isArray(entries) || !entries.every(entry => isRecord(entry) && isId(entry.id))) {
      return `\`${key}\` has to be a list of objects with an \`id\``
    }
    if (entries.some(({ id }) => id === ENV_CONNECTION)) return `The id "${ENV_CONNECTION}" is reserved`
    if (entries.length > max) return `There can be ${max} ${key} at most`
    const long = entries.find(({ name }) => typeof name === 'string' && name.trim().length > MAX_NAME_LENGTH)
    if (long) return `The name "${long.name.slice(0, 20)}…" is longer than ${MAX_NAME_LENGTH} characters`
  }
  const ids = Object.keys(MAX_ENTRIES).flatMap(key => (input[key] as Fields[] | undefined || []).map(({ id }) => id))
  const repeated = ids.find((id, index) => ids.indexOf(id) !== index)
  if (repeated) return `The id "${repeated}" is used by two entries`
  if (!(input.playlists as Fields[]).every(playlist => Array.isArray(playlist.items) && playlist.items.every(isRecord))) {
    return 'The `items` of a playlist have to be a list of objects'
  }
  if ((input.playlists as Playlist[]).some(playlist => playlist.items.length > MAX_PLAYLIST_ITEMS)) {
    return `A playlist can have ${MAX_PLAYLIST_ITEMS} entries at most`
  }
  return (input.screens as Fields[]).map(screen => settingsProblem('screen', screen, screenType(String(screen.type)))).find(Boolean)
    || (input.connections as Fields[] | undefined)?.map(entry => settingsProblem('connection', entry, connectionType(String(entry.type)))).find(Boolean)
}

/** The saved config, brought to the current version. */
export async function readConfig(files: string[]) {
  return parseConfig(await readStore<Fields>('config', { ...EMPTY }), files)
}

/** Saves a config that is based on the current revision. A stale one is not saved. */
export function writeConfig(files: string[], input: unknown): Promise<ConfigWrite> {
  return changeStore<Fields, ConfigWrite>('config', { ...EMPTY }, async (stored, save) => {
    const current = parseConfig(stored, files)
    const filled = withSecrets(record(input), current)
    const config = sanitizeConfig({ ...record(input), ...filled.entries }, files)
    if (config.revision !== current.revision) return { saved: false, config: current }
    const problem = filled.problem || usageProblem(config, current)
    if (problem) return { saved: false, problem, config: current }
    config.revision++
    for (const connection of config.connections) connection.revision = nextRevision(connection, current)
    await save({ version: CONFIG_VERSION, ...config })
    return { saved: true, config }
  })
}

/**
 * The config as the dashboard gets it: of a password, only whether it is set. The settings of a screen that is not in
 * the build, or of a connection without its form, are left out: nothing says which of them are passwords.
 */
export function dashboardConfig(config: Config): Config {
  return {
    ...config,
    screens: config.screens.map(screen => ({
      ...screen,
      settings: screen.unavailable ? {} : maskSecrets(screenType(screen.type)?.fields || [], screen.settings),
    })),
    connections: (config.connections || []).map(connection => ({
      ...connection,
      settings: connection.unavailable ? {} : maskSecrets(connectionType(connection.type)?.fields || [], connection.settings),
    })),
  }
}

/**
 * The settings the dashboard sent for a screen, with the saved passwords it does not have. It sends a new one as a text,
 * and `false` to clear it. A saved one is not used when the screen now reads from another server: it would be sent there.
 */
export function fillSecrets(type: string, input: unknown, saved?: ScreenInstance): { settings: Fields, problem?: string } {
  return fillForm(screenType(type)?.fields || [], input, saved?.type === type ? saved : undefined)
}

/** The settings a screen gets: every field of its form, with its default when the value is missing or of another kind. */
export function screenSettings(type: { fields: ScreenField[] } | undefined, input: unknown): ScreenSettings {
  const given = record(input)
  const settings: ScreenSettings = {}
  for (const field of type?.fields || []) {
    const value = given[field.key]
    if (field.type === 'password') settings[field.key] = typeof value === 'string' ? value.slice(0, maxTextLength(field.type)) : ''
    else if (field.type === 'connection') settings[field.key] = isId(value) ? value : ''
    else if (field.type === 'toggle') settings[field.key] = typeof value === 'boolean' ? value : field.default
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
    return found && !found.unavailable ? { type: found.type, settings: screenProps(config, found.type, found.settings) } : null
  }
  const [kind, id = ''] = ref.split(':')
  if (kind === 'screen') {
    const found = screen(id)
    return found && { kind: 'screen', ...found }
  }
  const mashup = kind === 'mashup' && config.mashups.find(mashup => mashup.id === id)
  return mashup ? { kind: 'mashup', layout: mashup.layout, parts: mashupSlots(mashup.layout).map((_, index) => screen(mashup.parts[index]!)) } : null
}

/** What a screen gets for its settings: those of its form, with each connection it uses instead of its id. */
export function screenProps(config: Config, type: string, settings: ScreenSettings): ScreenProps {
  const used = connectionFields(type).map(field => [field.key, findConnection(config, field.connection, settings[field.key])])
  return { ...settings, ...Object.fromEntries(used) }
}

/** The connection that is set in the environment, for a type that reads one from there. */
export function envConnection(type: string): Connection | null {
  const { env, label } = connectionType(type) || {}
  const settings = env ? (useRuntimeConfig() as Fields)[env] : undefined
  if (!label || !isRecord(settings) || typeof settings.url !== 'string' || !settings.url.trim()) return null
  return { id: ENV_CONNECTION, key: `${type}:${ENV_CONNECTION}:0`, name: label, settings: { ...settings } as ScreenSettings }
}

/** The connections of `app.config.ts`, by their type. */
export const connectionTypes = (): Record<string, ConnectionType> => (useAppConfig().byos as ByosConfig | undefined)?.connections || {}

export const connectionType = (name: string) => (Object.hasOwn(connectionTypes(), name) ? connectionTypes()[name] : undefined)

/** The form of a file of `screens/`, when it has one. `false`: the app hides this screen. */
export function screenForm(name: string): ScreenType | false | undefined {
  const forms: Record<string, ScreenType | false> = { ...SCREEN_TYPES, ...(useAppConfig().byos as ByosConfig | undefined)?.screens }
  return Object.hasOwn(forms, name) ? forms[name] : undefined
}

export const screenType = (name: string) => screenForm(name) || undefined

const connectionFields = (type: string) => (screenType(type)?.fields || []).filter(field => field.type === 'connection')

// an empty choice is the one of the environment. One that is gone is not: its screen would read from another server
function findConnection(config: Config, type: string, id: unknown): Connection | null {
  if (!id || id === ENV_CONNECTION) return envConnection(type)
  const found = config.connections?.find(connection => connection.id === id && connection.type === type && !connection.unavailable)
  return found ? { id: found.id, key: `${type}:${found.id}:${found.revision}`, name: found.name, settings: found.settings } : null
}

function withSecrets(input: Fields, current: SafeConfig) {
  let problem: string | undefined
  const screens = list(input.screens, MAX_ENTRIES.screens).map(record).map((screen) => {
    const saved = current.screens.find(({ id }) => id === screen.id)
    if (saved && isUnchangeable(screen, saved)) return { ...screen, settings: saved.settings }
    const filled = fillSecrets(text(screen.type, MAX_TYPE_LENGTH), screen.settings, saved)
    if (filled.problem) problem ||= `${text(screen.name) || screen.type}: ${filled.problem}`
    return { ...screen, settings: filled.settings }
  })
  if (input.connections === undefined) return { entries: { screens, connections: current.connections }, problem }

  const connections = list(input.connections, MAX_ENTRIES.connections).map(record).map((connection) => {
    const type = text(connection.type, MAX_TYPE_LENGTH)
    const saved = current.connections.find(({ id }) => id === connection.id)
    if (saved && isUnchangeable(connection, saved)) return { ...connection, settings: saved.settings }
    const name = text(connection.name) || saved?.name || type
    if (saved && saved.type !== type) problem ||= `${name}: the type of a connection cannot change`
    const filled = fillForm(connectionType(type)?.fields || [], connection.settings, saved)
    if (filled.problem) problem ||= `${name}: ${filled.problem}`
    return { ...connection, settings: filled.settings }
  })
  return { entries: { screens, connections }, problem }
}

// the dashboard had no form for it, nor its settings. That form can be back since: an open tab does not know
const isUnchangeable = (sent: Fields, saved: { type: string }) => sent.unavailable === true && saved.type === sent.type

function fillForm(fields: ScreenField[], input: unknown, saved?: SavedForm): { settings: Fields, problem?: string } {
  if (saved?.unavailable) return { settings: saved.settings }
  const settings = { ...record(input) }
  const moved = saved && movedAddress(fields, saved.settings, screenSettings({ fields }, settings))
  let problem: string | undefined
  for (const { key, label } of fields.filter(field => field.type === 'password')) {
    const value = settings[key]
    if (value === false || (value && typeof value === 'string')) continue
    settings[key] = saved?.settings[key]
    if (settings[key] && moved) problem ||= `Enter "${label}" again: "${moved.label}" is on another server now`
    if (!settings[key] && value === true) problem ||= `Enter "${label}" again: it is not saved any more`
  }
  return { settings, problem }
}

/** Why the connections of these screens cannot be saved: one that was removed, or that never was. */
function usageProblem(config: SafeConfig, current: SafeConfig) {
  for (const screen of config.screens) {
    for (const { key, connection: type } of connectionFields(screen.type)) {
      const id = screen.settings[key]
      if (!id || id === ENV_CONNECTION || config.connections.some(connection => connection.id === id && connection.type === type)) continue
      const removed = !config.connections.some(connection => connection.id === id) && current.connections.find(connection => connection.id === id)
      if (removed) return `"${removed.name}" is still used by the screen "${screen.name}"`
      // one that is saved already does not stop other changes: its screen gets `null`
      const saved = current.screens.find(({ id }) => id === screen.id)
      if (saved?.type !== screen.type || saved.settings[key] !== id) return `The screen "${screen.name}" uses a connection that does not exist`
    }
  }
}

function nextRevision(connection: SavedConnection, current: SafeConfig) {
  const saved = current.connections.find(({ id }) => id === connection.id)
  const content = ({ name, settings }: SavedConnection) => JSON.stringify([name, settings])
  if (saved && content(saved) === content(connection)) return saved.revision
  // the time, as a removed connection can come back with its id, and an older file from a backup
  return Math.max((saved?.revision ?? 0) + 1, Date.now())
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

/** Settings of a screen or a connection whose form is not known: kept as they are, for when its file is back. */
function keptSettings(input: unknown): ScreenSettings {
  const entries = Object.entries(record(input)).slice(0, 50).flatMap(([key, value]): Array<[string, SettingValue]> => {
    if (typeof value === 'string') return [[key, value.slice(0, maxTextLength())]]
    return typeof value === 'number' || typeof value === 'boolean' ? [[key, value]] : []
  })
  return Object.fromEntries(entries)
}

function settingsProblem(kind: 'screen' | 'connection', entry: Fields, form?: { fields: ScreenField[] }): string | undefined {
  const type = String(entry.type)
  if (type.length > MAX_TYPE_LENGTH) return `The \`type\` of a ${kind} is longer than ${MAX_TYPE_LENGTH} characters`
  for (const [key, value] of Object.entries(record(entry.settings))) {
    const field = form?.fields.find(field => field.key === key)
    const max = maxTextLength(field?.type)
    if (typeof value === 'string' && value.length > max) {
      return `"${field?.label || key}" of the ${kind} "${text(entry.name) || type}" is longer than ${max} characters`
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
