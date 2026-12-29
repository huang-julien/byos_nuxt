import { createTrmnlApiKey, isSameTrmnlApiKey } from '#trmnl/server'
import type { TrmnlDevice, TrmnlSetupAnswer } from '#trmnl/server'
import { MAX_CLOUD_KEY_LENGTH, MAX_NAME_LENGTH } from '#shared/byos'
import type { Device, DeviceLog, DeviceStatus, DeviceUpdate, Playlist, PlaylistItem, ShowingRef } from '#shared/byos'
import { changeJson, readJson, unlessBlocked, writeJson } from './store'

interface StoredDevice {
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
export type StoredDevices = Record<string, StoredDevice>
type Logs = Record<string, DeviceLog[]>

/** The last playlist entry a device was sent. */
interface Position {
  playlistId: string
  itemId: string
  /** Where the entry was, to go on from there when it was removed. */
  index: number
}
/** A number is what older versions saved: an index. */
type Positions = Record<string, Position | number>

/** How long "Pair a device" lets new devices in. */
export const PAIRING_MINUTES = 15
const MAC = /^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/
/** Devices that can wait to be accepted at once. */
const MAX_PENDING = 5
const KEPT_LOGS = 30
const LOGS_PER_POST = 20
const MAX_LOG_LENGTH = 2000
const MAX_HEADER_LENGTH = 64

/**
 * Gives a device a key of its own, to wait with until the admin accepts it. Refuses it while pairing is closed, or when
 * it already has a key: its MAC address is all it sends, and is not a secret.
 */
export async function pairDevice(device: TrmnlDevice): Promise<TrmnlSetupAnswer | false> {
  try {
    const result = await changeJson('devices', {} as StoredDevices, async (devices, save) => {
      // read in here: accepting a device closes pairing, and cannot come in between
      if (!await pairingUntil()) return
      const known = own(devices, device.id)
      if (known?.apiKey) return
      const apiKey = createTrmnlApiKey()
      const paired: StoredDevice = { name: '', playlist: null, added: new Date().toISOString(), ...known, apiKey, pending: true }
      // what an older version sent it says nothing about now
      delete paired.status
      const { kept, dropped } = makeRoom(without(devices, device.id))
      // added last, so that the pending ones are in the order they came
      await save({ ...kept, [device.id]: paired })
      return { apiKey, dropped }
    })
    if (!result) return false
    for (const id of result.dropped) await forgetActivity(id)
    console.log(`[byos] ${device.id} (${device.friendlyId}) was paired, and waits to be accepted`)
    return { apiKey: result.apiKey }
  }
  catch (error) {
    console.error(`[byos] ${device.id} cannot be paired:`, error)
    return false
  }
}

/** Lets a pending device use this server, and closes pairing. Answers `false` for a device that is not known. */
export function acceptDevice(id: string) {
  return changeJson('devices', {} as StoredDevices, async (devices, save) => {
    const stored = own(devices, id)
    if (!stored) return false
    if (!stored.pending) return true
    delete stored.pending
    // closed first: if this fails, the device still waits and can be accepted again
    await setPairing(false)
    await save(devices)
    return true
  })
}

/** The devices as they are saved, with their keys. */
export const readDevices = () => readJson<StoredDevices>('devices', {})

/** Whether this is the key the device was given. */
export function isDeviceKey(devices: StoredDevices, id: string, key: string) {
  return isSameTrmnlApiKey(key, own(devices, id)?.apiKey ?? '')
}

/** Until when a new device may register, in ms. 0: pairing is closed. */
export async function pairingUntil() {
  const { until } = await readJson('pairing', { until: 0 })
  return until > Date.now() ? until : 0
}

/** Opens pairing for a while, or closes it. Answers like `pairingUntil()`. */
export async function setPairing(open: boolean) {
  const until = open ? Date.now() + PAIRING_MINUTES * 60 * 1000 : 0
  await writeJson('pairing', { until })
  return until
}

/** The paired devices as the dashboard shows them, without their keys. */
export async function listDevices(): Promise<Device[]> {
  const logs = await unlessBlocked(() => readJson<Logs>('logs', {}), {})
  return Object.entries(await readDevices()).map(([id, { apiKey: _apiKey, cloudKey, ...device }]) => ({
    id,
    ...device,
    hasCloudKey: Boolean(cloudKey),
    logs: (own(logs, id) || []).filter(log => isObject(log?.entry)),
  }))
}

/** A paired device as the dashboard set it up, or `undefined` for one that may not use this server. */
export async function findDevice(id: string): Promise<StoredDevice | undefined> {
  return own(await readDevices(), id)
}

/** Whether this can be the id of a device: a MAC address, as nuxt-trmnl writes it. */
export function isDeviceId(id: unknown): id is string {
  return typeof id === 'string' && MAC.test(id)
}

/** Keeps what a device just said about itself, and what it was sent. */
export async function noteDevice(device: TrmnlDevice, showing: ShowingRef) {
  await withoutThrowing('the status of a device', () => changeJson('devices', {} as StoredDevices, async (devices, save) => {
    const stored = own(devices, device.id)
    if (!stored) return
    stored.status = {
      friendlyId: device.friendlyId,
      model: device.model?.slice(0, MAX_HEADER_LENGTH),
      width: device.width,
      height: device.height,
      firmware: device.firmwareVersion?.slice(0, MAX_HEADER_LENGTH),
      battery: device.batteryVoltage,
      rssi: device.rssi,
      seen: new Date().toISOString(),
      showing,
    }
    await save(devices)
  }))
}

/** Changes a device from the dashboard. `playlists` are the ids it can be given. */
export function updateDevice(id: string, update: DeviceUpdate, playlists: string[]) {
  return changeJson('devices', {} as StoredDevices, async (devices, save) => {
    const stored = own(devices, id)
    if (!stored) return 'unknown-device'
    if (typeof update.playlist === 'string' && !playlists.includes(update.playlist)) return 'unknown-playlist'
    if (typeof update.name === 'string') {
      stored.name = update.name.trim()
      if (stored.name.length > MAX_NAME_LENGTH) return 'long-name'
    }
    if (update.playlist === null || typeof update.playlist === 'string') stored.playlist = update.playlist
    if (typeof update.cloudKey === 'string') {
      const cloudKey = update.cloudKey.trim()
      if (cloudKey.length > MAX_CLOUD_KEY_LENGTH) return 'long-key'
      if (cloudKey) stored.cloudKey = cloudKey
      else delete stored.cloudKey
    }
    await save(devices)
    return 'updated'
  })
}

/** The device loses its place here: its key stops working, and it gets another one if it is paired again. */
export async function removeDevice(id: string) {
  const removed = await changeJson('devices', {} as StoredDevices, async (devices, save) => {
    if (!own(devices, id)) return false
    await save(without(devices, id))
    return true
  })
  if (removed) await forgetActivity(id)
  return removed
}

/** Keeps the last logs of a paired device, newest first. What is not an object is dropped, and long entries are cut. */
export async function addLogs(id: string, entries: unknown[]) {
  const at = new Date().toISOString()
  const added = entries.filter(isObject).slice(0, LOGS_PER_POST).map(entry => ({ at, entry: shortened(entry) })).reverse()
  if (!added.length) return
  await withoutThrowing('the logs of a device', () => changeJson('logs', {} as Logs, async (logs, save) => {
    // read in here: when it is removed right after, so are these logs
    if (await findDevice(id)) await save({ ...logs, [id]: [...added, ...(own(logs, id) || [])].slice(0, KEPT_LOGS) })
  }))
}

/** The entries of a playlist in the order a device gets them, from the one after the last it was sent. */
export async function upcomingItems(id: string, playlist: Playlist): Promise<PlaylistItem[]> {
  const { items } = playlist
  const last = await withoutThrowing('the position of a device', async () =>
    own(await readJson<Positions>('positions', {}), positionKey(id)))
  let next = 0
  if (typeof last === 'number') next = last + 1
  else if (last?.playlistId === playlist.id) {
    const index = items.findIndex(item => item.id === last.itemId)
    // the entry after a removed one took its place
    next = index < 0 ? last.index : index + 1
  }
  return [...items.slice(next), ...items.slice(0, next)]
}

/** Remembers the playlist entry a device was just sent. */
export async function savePosition(id: string, playlist: Playlist, itemId: string) {
  const position: Position = { playlistId: playlist.id, itemId, index: playlist.items.findIndex(item => item.id === itemId) }
  await withoutThrowing('the position of a device', () =>
    changeJson('positions', {} as Positions, (positions, save) => save({ ...positions, [positionKey(id)]: position })))
}

const positionKey = (id: string) => `playlist:${id.replace(/[^0-9A-Za-z]/g, '')}`

// drops the devices that have waited longest, for one more: those the dashboard had set up only lose their key
function makeRoom(devices: StoredDevices) {
  const pending = Object.keys(devices).filter(id => devices[id]!.pending)
  const dropped = pending.slice(0, Math.max(0, pending.length - MAX_PENDING + 1))
  const kept = Object.entries(devices).flatMap(([id, device]): Array<[string, StoredDevice]> => {
    if (!dropped.includes(id)) return [[id, device]]
    const { apiKey: _apiKey, pending: _pending, ...settings } = device
    return device.name || device.playlist || device.cloudKey ? [[id, settings]] : []
  })
  return { kept: Object.fromEntries(kept), dropped }
}

// the key is already gone: what cannot be cleaned up does not turn that into an error
async function forgetActivity(id: string) {
  await withoutThrowing('the logs of a removed device', () =>
    changeJson('logs', {} as Logs, (logs, save) => save(without(logs, id))))
  await withoutThrowing('the position of a removed device', () =>
    changeJson('positions', {} as Positions, (positions, save) => save(without(positions, positionKey(id)))))
}

function own<T>(values: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(values, key) ? values[key] : undefined
}

function without<T>(values: Record<string, T>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(values).filter(([name]) => name !== key))
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function shortened(entry: Record<string, unknown>) {
  const json = JSON.stringify(entry)
  if (json.length <= MAX_LOG_LENGTH) return entry
  const message = [entry.message, entry.log_message].find(value => typeof value === 'string') ?? json
  return { message: `${String(message).slice(0, MAX_LOG_LENGTH)}…` }
}

/** A device still gets its screen when the storage is full or read-only. */
async function withoutThrowing<T>(what: string, run: () => Promise<T>): Promise<T | undefined> {
  try {
    return await run()
  }
  catch (error) {
    console.error(`[byos] ${what} cannot be read or saved:`, error)
  }
}
