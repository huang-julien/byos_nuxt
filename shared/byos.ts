/** Playlist entry that follows the playlist a device has on trmnl.com: its next screen each time. */
export const CLOUD_REF = 'cloud'
/** Longest name of a device, a screen, a mashup or a playlist. */
export const MAX_NAME_LENGTH = 60
/** Longest device API key of trmnl.com. */
export const MAX_CLOUD_KEY_LENGTH = 200

/** What a playlist entry points at. */
export type PlaylistRef = typeof CLOUD_REF | `screen:${string}` | `mashup:${string}`
/** `welcome`: the playlist is empty. `unavailable`: it has entries, and none of them can be shown. */
export type ShowingRef = PlaylistRef | 'welcome' | 'unavailable'

export const screenRef = (id: string): PlaylistRef => `screen:${id}`
export const mashupRef = (id: string): PlaylistRef => `mashup:${id}`
export const isId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9]{1,16}$/.test(id)
export const newId = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')

/** The value of a `connection` field for the connection that was set in the environment. No saved entry can have this id. */
export const ENV_CONNECTION = 'env'

export type SettingValue = string | number | boolean
/** For the dashboard, a `password` is only whether one is saved. It sends `true` to keep that one, `false` to clear it. */
export type ScreenSettings = Record<string, SettingValue>

interface FieldOptions {
  key: string
  label: string
  help?: string
  placeholder?: string
  /** The dashboard does not save the form while it is empty. */
  required?: boolean
  /** For `select`. */
  options?: Array<{ label: string, value: string }>
  /** For `number`. */
  min?: number
  max?: number
}

/**
 * One input of the form the dashboard builds for a screen. Its value reaches the screen as the prop named `key`.
 * A `password` has no default: `app.config` is part of the scripts of the dashboard.
 * The value of a `connection` is the id of a saved one, `env`, or empty. The screen gets a `Connection`, or `null`.
 */
export type ScreenField = FieldOptions & (
  | { type: 'text' | 'textarea' | 'url' | 'number' | 'select' | 'toggle', default: SettingValue }
  | { type: 'password', default?: never }
  | {
    type: 'connection'
    /** Which of `connections` in `app.config` it takes. */
    connection: string
    default?: never
  }
)

/** Longest text a field of this type takes. */
export const maxTextLength = (type?: ScreenField['type']) => (!type || type === 'textarea' || type === 'password' ? 2000 : 500)

/** What the form of something new starts with. */
export const defaultSettings = (fields: ScreenField[]): ScreenSettings =>
  Object.fromEntries(fields.map(field => [field.key, field.default ?? (field.type === 'password' ? false : '')]))

/** The settings without their passwords: only whether each one is set. */
export function maskSecrets(fields: ScreenField[], settings: ScreenSettings): ScreenSettings {
  const secrets = fields.filter(field => field.type === 'password').map(field => [field.key, Boolean(settings[field.key])])
  return { ...settings, ...Object.fromEntries(secrets) }
}

/** Turns the passwords the dashboard wanted to keep into none, where the latest saved settings have none to keep. */
export function dropLostSecrets(fields: ScreenField[], settings: ScreenSettings, saved?: ScreenSettings) {
  for (const { key, type } of fields) if (type === 'password' && settings[key] === true && saved?.[key] !== true) settings[key] = false
}

/** The first address that is on another server than the saved one: a saved password must not follow it there. */
export function movedAddress(fields: ScreenField[], saved: ScreenSettings, settings: ScreenSettings) {
  return fields.find(field => field.type === 'url' && originOf(saved[field.key]) !== originOf(settings[field.key]))
}

/** A kind of server, or account, that several screens can share: its form is filled in once. */
export interface ConnectionType {
  label: string
  /** A Lucide icon, such as `i-lucide-server`. */
  icon: string
  /** Key of `runtimeConfig` that holds the settings of a read-only one. It is there when its `url` is not empty. */
  env?: string
  fields: Array<Exclude<ScreenField, { type: 'connection' }>>
}

/** What a screen gets for a `connection` field. */
export interface Connection {
  id: string
  /** Another one after each change of the connection. It holds no secret: it can name a cache or a session. */
  key: string
  name: string
  /** With its passwords. */
  settings: ScreenSettings
}

/** A file of `screens/` and the form that configures it. */
export interface ScreenType {
  label: string
  description: string
  /** A Lucide icon, such as `i-lucide-sun`. */
  icon: string
  fields: ScreenField[]
}

/** A link of the header. */
export interface NavLink {
  label: string
  to: string
  /** A Lucide icon, such as `i-lucide-sun`. */
  icon?: string
}

/** `byos` in `app.config.ts`. */
export interface ByosConfig {
  /** Name of the app: in the header, on the login page and as the title of the document. */
  title?: string
  /** Links shown after those of the dashboard. */
  nav?: NavLink[]
  /**
   * The form of each file of `screens/`, by its name. It replaces the whole form of a built-in screen.
   *
   * @remarks `false` hides the screen
   */
  screens?: Record<string, ScreenType | false>
  /** The connections the dashboard can save, by the name a `connection` field uses. */
  connections?: Record<string, ConnectionType>
}

declare module 'nuxt/schema' {
  interface CustomAppConfig {
    byos?: ByosConfig
  }
}

/** A screen as the dashboard configured it: the same file can be added several times, each with its settings. */
export interface ScreenInstance {
  id: string
  /** File of `screens/`, without `.vue`. */
  type: string
  name: string
  settings: ScreenSettings
  /** Set by the server when the file is not in this build. The screen is kept, and not drawn. */
  unavailable?: true
}

/** A connection as the dashboard saved it. */
export interface SavedConnection {
  id: string
  /** Name of its form in `connections` of `app.config`. */
  type: string
  name: string
  /** Goes up when its name or its settings change, and is never used twice for an id. What a save sends is ignored. */
  revision: number
  settings: ScreenSettings
  /** Set by the server when its type is not in `app.config`. The connection is kept, and not used. */
  unavailable?: true
}

type MashupView = 'half-vertical' | 'half-horizontal' | 'quadrant'
interface MashupLayout {
  label: string
  /** How the groups sit next to each other. The parts of a group go the other way. */
  direction: 'row' | 'column'
  groups: Array<Array<{ label: string, view: MashupView }>>
}

const half = (label: string, view: MashupView) => [{ label, view }]
const quadrants = (first: string, second: string) => [
  { label: first, view: 'quadrant' as const },
  { label: second, view: 'quadrant' as const },
]

/** The mashup layouts of trmnl.com, under the same names. */
export const MASHUP_LAYOUTS = {
  '1Lx1R': {
    label: 'Two halves, side by side',
    direction: 'row',
    groups: [half('Left', 'half-vertical'), half('Right', 'half-vertical')],
  },
  '1Tx1B': {
    label: 'Two halves, top and bottom',
    direction: 'column',
    groups: [half('Top', 'half-horizontal'), half('Bottom', 'half-horizontal')],
  },
  '1Lx2R': {
    label: 'Half on the left, two quadrants on the right',
    direction: 'row',
    groups: [half('Left', 'half-vertical'), quadrants('Top right', 'Bottom right')],
  },
  '2Lx1R': {
    label: 'Two quadrants on the left, half on the right',
    direction: 'row',
    groups: [quadrants('Top left', 'Bottom left'), half('Right', 'half-vertical')],
  },
  '1Tx2B': {
    label: 'Half on top, two quadrants below',
    direction: 'column',
    groups: [half('Top', 'half-horizontal'), quadrants('Bottom left', 'Bottom right')],
  },
  '2Tx1B': {
    label: 'Two quadrants on top, half below',
    direction: 'column',
    groups: [quadrants('Top left', 'Top right'), half('Bottom', 'half-horizontal')],
  },
  '2x2': {
    label: 'Four quadrants',
    direction: 'column',
    groups: [quadrants('Top left', 'Top right'), quadrants('Bottom left', 'Bottom right')],
  },
} satisfies Record<string, MashupLayout>

export type MashupLayoutName = keyof typeof MASHUP_LAYOUTS
export const isMashupLayout = (name: unknown): name is MashupLayoutName =>
  typeof name === 'string' && Object.hasOwn(MASHUP_LAYOUTS, name)
export const mashupLayout = (name: MashupLayoutName): MashupLayout => MASHUP_LAYOUTS[name]
/** The parts of a layout, in the order `Mashup.parts` fills them. */
export const mashupSlots = (name: MashupLayoutName) => mashupLayout(name).groups.flat()

/** Several configured screens on the display at once. */
export interface Mashup {
  id: string
  name: string
  layout: MashupLayoutName
  /**
   * The id of a configured screen for each part of the layout. Empty: nothing there yet.
   * There can be more than the layout has: they are kept for a layout with more parts.
   */
  parts: string[]
}

export interface PlaylistItem {
  /** Tells the entries of a playlist apart. It stays the same when the entry moves. */
  id: string
  ref: PlaylistRef
  /** Minutes on the device. `null`: the default duration. Ignored for `cloud`: trmnl.com decides. */
  minutes: number | null
}

export interface Playlist {
  id: string
  name: string
  items: PlaylistItem[]
}

/** Everything the dashboard saves, but the devices. */
export interface Config {
  /** Goes up by one on each save. A save has to send the one it was based on. */
  revision: number
  /** Minutes a screen stays, unless its playlist entry says otherwise. */
  minutes: number
  screens: ScreenInstance[]
  mashups: Mashup[]
  /** Never empty. */
  playlists: Playlist[]
  /** Id of the playlist of the devices that were not given one. */
  defaultPlaylist: string
  /** The server always sends them. Left out of a save, they stay as they are. */
  connections?: SavedConnection[]
}

/** What a device said about itself the last time it asked for a screen. */
export interface DeviceStatus {
  friendlyId: string
  model?: string
  width: number
  height: number
  firmware?: string
  /** Volts. */
  battery?: number
  /** dBm. */
  rssi?: number
  /** ISO date of its last call. */
  seen: string
  /** What it was sent then. */
  showing?: ShowingRef
}

/** A device as it is saved, with its keys. */
export interface StoredDevice {
  name: string
  playlist: string | null
  /** The key it was given when it was paired. Missing for one paired by an older version, until it is paired again. */
  apiKey?: string
  /** Set until the admin accepts it. */
  pending?: true
  /** Its key on trmnl.com. */
  cloudKey?: string
  added: string
  status?: DeviceStatus
}
/** By MAC address, in capitals. */
export type StoredDevices = Record<string, StoredDevice>

export interface DeviceLog {
  /** ISO date the server got it. */
  at: string
  entry: Record<string, unknown>
}

/** A TRMNL that was paired with this server. */
export interface Device {
  /** Its MAC address. */
  id: string
  name: string
  /** Id of its playlist. `null`: the default one. */
  playlist: string | null
  /** Set until the admin accepts it: it has a key, and only gets the welcome screen. */
  pending?: true
  /** Whether it has a device API key of trmnl.com, for the `cloud` playlist entry. The key itself is never sent. */
  hasCloudKey: boolean
  added: string
  status?: DeviceStatus
  logs: DeviceLog[]
}

export interface DeviceUpdate {
  name?: string
  playlist?: string | null
  /** Left out: kept. Empty: removed. */
  cloudKey?: string
}

/** A file of the storage that was damaged. */
export interface StoreNotice {
  /** Its name, without `.json`. */
  file: string
  /** Whether its backup took its place. If not, what needs it is refused until it is restored by hand or started over. */
  restored: boolean
  /** ISO date the damage was found. */
  at: string
}

/** What an app hands over from the data it had before this one. It is checked as a whole before any of it is saved. */
export interface ByosImportResult {
  config: Config
  devices: StoredDevices
  /** Other files to save, by the name `readStore()` takes. */
  stores?: Record<string, object>
  /** Shown in the dashboard until they are dismissed. */
  warnings?: string[]
}

/** How the import of existing data went. */
export interface ImportStatus {
  /** `failed`: nothing can be read or saved until it is run again or skipped. */
  state: 'none' | 'done' | 'skipped' | 'failed'
  /** Why it failed. */
  error?: string
  warnings: string[]
}

/** What the dashboard reads. */
export interface State {
  /** The clock of the server, in ms: that of the browser can be off. */
  now: number
  config: Config
  devices: Device[]
  /** Files of `screens/` the dashboard can add, with the form of those that have one. */
  types: Record<string, ScreenType>
  /** ISO date until which a new device may register. `null`: pairing is closed. */
  pairingUntil: string | null
  /** An empty `config` or `devices` stands in for a file that is blocked. */
  notices: StoreNotice[]
  /** While it has failed, `config` and `devices` are empty. */
  import: ImportStatus
  /** The types of connections that are set in the environment. */
  envConnections: string[]
}

/** The playlist with this id, or the default one when there is none. */
export const playlistOrDefault = (config: Config, id?: string | null) =>
  config.playlists.find(playlist => playlist.id === id)
  || config.playlists.find(playlist => playlist.id === config.defaultPlaylist)
  || config.playlists[0]!

/** Volts of a TRMNL battery as a rough charge, the way trmnl.com shows it. */
export function batteryPercent(volts: number) {
  return Math.round(Math.min(1, Math.max(0, (volts - 3) / (4.08 - 3))) * 100)
}

function originOf(address: SettingValue | undefined) {
  const text = String(address ?? '')
  const origin = URL.canParse(text) ? new URL(text).origin : 'null'
  return origin === 'null' ? text : origin
}
