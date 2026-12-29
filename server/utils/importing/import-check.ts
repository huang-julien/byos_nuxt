import { CLOUD_REF, ENV_CONNECTION, MAX_CLOUD_KEY_LENGTH, MAX_NAME_LENGTH, isId, isMashupLayout, mashupRef, mashupSlots, maxTextLength, screenRef } from '#byos'
import type { ByosImportResult, Config, DeviceStatus, ScreenField, StoredDevices } from '#byos'
import { MAX_ENTRIES, MAX_PLAYLIST_ITEMS, MAX_TYPE_LENGTH, connectionType, sanitizeConfig, screenType } from '../byos/config'
import { isDeviceId } from '../byos/devices'

type Fields = Record<string, unknown>
type Kind = 'connections' | 'screens' | 'mashups' | 'playlists'

const RESULT_KEYS = ['config', 'devices', 'stores', 'warnings']
const DEVICE_KEYS = ['name', 'playlist', 'apiKey', 'pending', 'cloudKey', 'added', 'status']
const STORE_NAME = /^[a-z0-9-]{1,32}$/
const RESERVED_STORES = ['config', 'devices', 'logs', 'positions', 'pairing', 'notices', 'import', 'import-staged', 'import-skip']
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/
const SHOWING = /^(?:cloud|welcome|unavailable|(?:screen|mashup):[a-z0-9]{1,16})$/
const MAX_DAY_MINUTES = 24 * 60
const MAX_STATUS_LENGTH = 64
/** Settings kept for a screen that is not in the build. */
const MAX_UNKNOWN_SETTINGS = 50
const LABELS: Record<Kind, string> = { connections: 'Connection', screens: 'Screen', mashups: 'Mashup', playlists: 'Playlist' }

/**
 * What an import is about to save, checked as a whole: nothing is repaired or dropped but the last status of a device.
 * Throws an error that names the first wrong entry, and never what it holds.
 */
export function checkImport(result: ByosImportResult, files: string[]): Required<ByosImportResult> {
  const given = asJson(result)
  knownKeys(given, RESULT_KEYS, 'The import')
  const warnings = given.warnings ?? []
  if (!Array.isArray(warnings) || !warnings.every(warning => typeof warning === 'string')) fail('`warnings` has to be a list of texts')
  const found = [...warnings]
  const config = checkConfig(given.config, files, found)
  return { config, devices: checkDevices(given.devices, config, found), stores: checkStores(given.stores ?? {}), warnings: found }
}

function checkConfig(input: unknown, files: string[], warnings: string[]): Config {
  if (!isRecord(input)) fail('`config` has to be an object')
  const { version: _version, ...given } = input
  const config: Fields = { ...given, connections: given.connections ?? [] }
  if (!Number.isSafeInteger(config.revision) || (config.revision as number) < 0) fail('`revision` of the config has to be a whole number')
  if (!isMinutes(config.minutes)) fail(`\`minutes\` of the config has to be a whole number from 1 to ${MAX_DAY_MINUTES}`)

  const ids = new Set<string>()
  const connections = entriesOf(config, 'connections', ids)
  const screens = entriesOf(config, 'screens', ids)
  const mashups = entriesOf(config, 'mashups', ids)
  const playlists = entriesOf(config, 'playlists', ids)

  for (const { entry, label } of connections) {
    const form = connectionType(typeOf(entry, label))
    if (!form) fail(`${label}: its type is not in \`app.config\``)
    // the server counts from 1: an app has nothing to say here
    entry.revision ||= 1
    if (!Number.isSafeInteger(entry.revision) || (entry.revision as number) < 1) fail(`${label}: \`revision\` has to be a whole number, or left out`)
    checkSettings(form.fields, entry.settings, label, connections)
  }
  for (const { entry, label } of screens) {
    const type = typeOf(entry, label)
    if (files.includes(type)) checkSettings(screenType(type)?.fields || [], entry.settings, label, connections)
    else {
      checkUnknownSettings(entry.settings, label)
      warnings.push(`${label}: "${type}" is not in this build. It is kept, and not shown.`)
    }
  }

  const screenIds = screens.map(({ entry }) => entry.id)
  for (const { entry: { layout, parts }, label } of mashups) {
    if (!isMashupLayout(layout)) fail(`${label}: its layout is not known`)
    if (!Array.isArray(parts) || parts.length < mashupSlots(layout).length || parts.length > 4) fail(`${label}: \`parts\` needs one for each part of its layout, and 4 at most`)
    const wrong = parts.findIndex(part => part !== '' && !screenIds.includes(part))
    if (wrong >= 0) fail(`${label}: part ${wrong + 1} is not a screen`)
  }

  const refs = new Set<unknown>([CLOUD_REF, ...screenIds.map(id => screenRef(id as string)), ...mashups.map(({ entry }) => mashupRef(entry.id as string))])
  if (!playlists.length) fail('The config needs a playlist')
  for (const { entry, label } of playlists) checkItems(entry.items, label, refs)
  if (!playlists.some(({ entry }) => entry.id === config.defaultPlaylist)) fail('`defaultPlaylist` is not one of the playlists')

  // whatever was not looked at above would be changed on the first read
  const safe = sanitizeConfig(config, files)
  const changed = difference(withoutMarks(config), withoutMarks(safe as unknown as Fields))
  if (changed) fail(`\`config${changed}\` is not something this server keeps`)
  return safe
}

function entriesOf(config: Fields, kind: Kind, ids: Set<string>) {
  const entries = config[kind]
  if (!Array.isArray(entries)) fail(`\`${kind}\` of the config has to be a list`)
  if (entries.length > MAX_ENTRIES[kind]) fail(`There can be ${MAX_ENTRIES[kind]} ${kind} at most`)
  return entries.map((entry, index) => {
    const place = `${LABELS[kind]} ${index + 1}`
    if (!isRecord(entry)) fail(`${place} has to be an object`)
    const { id, name } = entry
    if (!isId(id)) fail(`${place}: its id has to be 1 to 16 lowercase letters or digits`)
    if (id === ENV_CONNECTION) fail(`${place}: the id "${ENV_CONNECTION}" is reserved`)
    if (ids.has(id)) fail(`${place}: its id "${id}" is taken by another entry`)
    ids.add(id)
    if (!isText(name)) fail(`${LABELS[kind]} "${id}": its name has to be a text of 1 to ${MAX_NAME_LENGTH} characters, without spaces around it`)
    return { entry, label: `${LABELS[kind]} "${id}" (${name})` }
  })
}

function typeOf({ type }: Fields, label: string) {
  if (!isText(type, MAX_TYPE_LENGTH)) fail(`${label}: its type has to be a text of 1 to ${MAX_TYPE_LENGTH} characters`)
  return type
}

function checkSettings(fields: ScreenField[], input: unknown, label: string, connections: Array<{ entry: Fields }>) {
  if (!isRecord(input)) fail(`${label}: \`settings\` has to be an object`)
  knownKeys(input, fields.map(({ key }) => key), label)
  for (const field of fields) {
    if (!Object.hasOwn(input, field.key)) fail(`${label}: "${field.key}" is missing`)
    const problem = valueProblem(field, input[field.key], connections)
    if (problem) fail(`${label}: "${field.key}" has to be ${problem}`)
  }
}

function valueProblem(field: ScreenField, value: unknown, connections: Array<{ entry: Fields }>): string | undefined {
  if (field.type === 'toggle') return typeof value === 'boolean' ? undefined : 'true or false'
  if (field.type === 'number') {
    const { min = -Infinity, max = Infinity } = field
    return typeof value === 'number' && value >= min && value <= max ? undefined : `a number${field.min === undefined ? '' : `, ${min} or more`}${field.max === undefined ? '' : `, ${max} or less`}`
  }
  if (field.type === 'select') return field.options?.some(option => option.value === value) ? undefined : 'one of its options'
  if (field.type === 'connection') {
    const isKnown = value === '' || value === ENV_CONNECTION || connections.some(({ entry }) => entry.id === value && entry.type === field.connection)
    return isKnown ? undefined : `empty, "${ENV_CONNECTION}", or the id of a "${field.connection}" connection`
  }
  const max = maxTextLength(field.type)
  return typeof value === 'string' && value.length <= max ? undefined : `a text of ${max} characters at most`
}

function checkUnknownSettings(input: unknown, label: string) {
  if (!isRecord(input)) fail(`${label}: \`settings\` has to be an object`)
  const settings = Object.entries(input)
  if (settings.length > MAX_UNKNOWN_SETTINGS) fail(`${label}: there can be ${MAX_UNKNOWN_SETTINGS} settings at most`)
  const max = maxTextLength()
  for (const [key, value] of settings) {
    const isKept = typeof value === 'string' ? value.length <= max : typeof value === 'number' || typeof value === 'boolean'
    if (!isKept) fail(`${label}: "${key}" has to be a text of ${max} characters at most, a number, true or false`)
  }
}

function checkItems(items: unknown, label: string, refs: Set<unknown>) {
  if (!Array.isArray(items)) fail(`${label}: \`items\` has to be a list`)
  if (items.length > MAX_PLAYLIST_ITEMS) fail(`${label}: there can be ${MAX_PLAYLIST_ITEMS} entries at most`)
  const used = new Set<unknown>()
  for (const [index, item] of items.entries()) {
    const place = `${label}, entry ${index + 1}`
    if (!isRecord(item)) fail(`${place} has to be an object`)
    const { id, ref, minutes } = item
    if (!isId(id)) fail(`${place}: its id has to be 1 to 16 lowercase letters or digits`)
    if (used.has(id)) fail(`${place}: its id "${id}" is taken by another entry`)
    used.add(id)
    if (!refs.has(ref)) fail(`${place}: \`ref\` is not a screen, a mashup or "${CLOUD_REF}"`)
    if (ref === CLOUD_REF && minutes !== null) fail(`${place}: \`minutes\` has to be null for "${CLOUD_REF}"`)
    if (minutes !== null && !isMinutes(minutes)) fail(`${place}: \`minutes\` has to be null, or a whole number from 1 to ${MAX_DAY_MINUTES}`)
  }
}

function checkDevices(input: unknown, { playlists }: Config, warnings: string[]): StoredDevices {
  if (!isRecord(input)) fail('`devices` has to be an object')
  const devices = Object.entries(input).map(([id, device], index) => {
    if (!isDeviceId(id)) fail(`Device ${index + 1}: its key has to be a MAC address in capitals, such as "AA:BB:CC:DD:EE:FF"`)
    const label = `Device ${id}`
    if (!isRecord(device)) fail(`${label} has to be an object`)
    const { status, ...rest } = device
    knownKeys(rest, DEVICE_KEYS, label)
    const { name, playlist, apiKey, pending, cloudKey, added } = rest
    if (name !== '' && !isText(name)) fail(`${label}: its name has to be a text of ${MAX_NAME_LENGTH} characters at most, without spaces around it`)
    if (playlist !== null && !playlists.some(({ id }) => id === playlist)) fail(`${label}: \`playlist\` has to be null or the id of a playlist`)
    if (typeof apiKey !== 'string' || !apiKey) fail(`${label}: \`apiKey\` has to be a text that is not empty`)
    if (pending !== undefined && pending !== true) fail(`${label}: \`pending\` has to be true or left out`)
    if (cloudKey !== undefined && !isText(cloudKey, MAX_CLOUD_KEY_LENGTH)) fail(`${label}: \`cloudKey\` has to be a text of 1 to ${MAX_CLOUD_KEY_LENGTH} characters, or left out`)
    if (!isDate(added)) fail(`${label}: \`added\` has to be an ISO date`)
    if (status === undefined) return [id, rest]
    const known = deviceStatus(status)
    if (!known) warnings.push(`${label}: its last status could not be read, and was left out.`)
    return [id, known ? { ...rest, status: known } : rest]
  })
  return Object.fromEntries(devices)
}

// only what the device said last: it is replaced on its next call, so it never stops an import
function deviceStatus(input: unknown): DeviceStatus | undefined {
  if (!isRecord(input)) return
  const { friendlyId, width, height, seen, showing } = input
  const texts = Object.fromEntries(['model', 'firmware'].flatMap(key => (input[key] == null ? [] : [[key, input[key]]])))
  const numbers = Object.fromEntries(['battery', 'rssi'].flatMap(key => (input[key] == null ? [] : [[key, input[key]]])))
  const isValid = [friendlyId, ...Object.values(texts)].every(value => typeof value === 'string' && value.length <= MAX_STATUS_LENGTH)
    && [width, height, ...Object.values(numbers)].every(value => typeof value === 'number')
    && isDate(seen) && (showing == null || (typeof showing === 'string' && SHOWING.test(showing)))
  if (!isValid) return
  return { friendlyId, width, height, ...texts, ...numbers, seen, ...(showing == null ? {} : { showing }) } as DeviceStatus
}

function checkStores(input: unknown): Record<string, object> {
  if (!isRecord(input)) fail('`stores` has to be an object')
  for (const [index, [name, value]] of Object.entries(input).entries()) {
    if (!STORE_NAME.test(name)) fail(`Store ${index + 1}: its name has to be 1 to 32 lowercase letters, digits or hyphens`)
    if (RESERVED_STORES.includes(name)) fail(`Store "${name}": this name is taken by the server`)
    if (!isRecord(value)) fail(`Store "${name}" has to be an object`)
  }
  return input as Record<string, object>
}

function fail(message: string): never {
  throw new Error(message)
}

// what the storage would give back: no `undefined`, no dates
function asJson(value: unknown): Fields {
  let json: unknown
  try {
    json = JSON.parse(JSON.stringify(value))
  }
  catch {
    fail('The import cannot be saved as JSON')
  }
  if (!isRecord(json)) fail('The import has to be an object')
  return json
}

function knownKeys(value: Fields, keys: string[], label: string) {
  const unknown = Object.keys(value).find(key => !keys.includes(key))
  if (unknown !== undefined) fail(`${label}: "${unknown.slice(0, MAX_NAME_LENGTH)}" is not known`)
}

/** Where two JSON values differ first, such as `.screens[0].name`. */
function difference(a: unknown, b: unknown): string | undefined {
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return ''
    return a.map((value, index) => ({ index, path: difference(value, b[index]) }))
      .filter(({ path }) => path !== undefined).map(({ index, path }) => `[${index}]${path}`)[0]
  }
  if (!isRecord(a) || !isRecord(b)) return a === b ? undefined : ''
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const path = Object.hasOwn(a, key) && Object.hasOwn(b, key) ? difference(a[key], b[key]) : ''
    if (path !== undefined) return `.${key}${path}`
  }
}

// `unavailable` says what this build has, not what the entry is
function withoutMarks(config: Fields): Fields {
  const unmarked = (entries: unknown) => (entries as Fields[]).map(({ unavailable: _unavailable, ...entry }) => entry)
  return { ...config, screens: unmarked(config.screens), connections: unmarked(config.connections) }
}

function isText(value: unknown, max = MAX_NAME_LENGTH): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max && value === value.trim()
}

const isMinutes = (value: unknown) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_DAY_MINUTES
const isDate = (value: unknown) => typeof value === 'string' && ISO_DATE.test(value) && !Number.isNaN(Date.parse(value))

function isRecord(value: unknown): value is Fields {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}
