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

export type SettingValue = string | number | boolean
export type ScreenSettings = Record<string, SettingValue>

/** One input of the form the dashboard builds for a screen. Its value reaches the screen as the prop named `key`. */
export interface ScreenField {
  key: string
  label: string
  type: 'text' | 'textarea' | 'url' | 'number' | 'select' | 'toggle'
  default: SettingValue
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

/** Longest text a field of this type takes. */
export const maxTextLength = (type?: ScreenField['type']) => (!type || type === 'textarea' ? 2000 : 500)

/** A file of `screens/` and the form that configures it. */
export interface ScreenType {
  label: string
  description: string
  /** A Lucide icon, such as `i-lucide-sun`. */
  icon: string
  fields: ScreenField[]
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
