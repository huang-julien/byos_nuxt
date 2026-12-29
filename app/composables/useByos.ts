import { CLOUD_REF, mashupRef, screenRef } from '#shared/byos'
import type { Config, DeviceUpdate, ScreenInstance, ScreenSettings, State } from '#shared/byos'

interface FailedCall { status?: number, data?: { message?: string, config?: Config } }

const WRITE_TIMEOUT = 15000

/** What the dashboard shows, and the calls that change it. Loaded in the browser: the server renders no data. */
export function useByos() {
  const state = useState<State | null>('byos', () => null)
  // why the last load failed. It is shown until one works: a toast would come back with each poll
  const loadError = useState('byos-load-error', () => '')
  // how far the clock of the server is ahead of this one, in ms
  const clockOffset = useState('byos-clock-offset', () => 0)
  const toast = useToast()
  const writes = useState('byos-writes', () => 0)
  const saving = computed(() => writes.value > 0)

  // `false` is what cancels a save
  function changedElsewhere() {
    toast.add({ title: 'Changed somewhere else', description: 'The latest version is loaded now. Make your change again.', color: 'warning' })
    return false
  }

  async function failed(error: unknown) {
    const { status, data } = error as FailedCall
    if (status === 401) return navigateTo('/login', { external: true })
    if (status === 409 && data?.config) return changedElsewhere()
    toast.add(status
      ? { title: 'Not saved', description: reasonOf(error), color: 'error' }
      : { title: 'The server did not answer', description: 'Your change may not be saved.', color: 'error' })
    // it may be saved all the same, or a file may be blocked. Not awaited: the next save does not wait for a server that hangs
    if (!status || status >= 500) load()
  }

  async function load() {
    const sent = ++steps
    try {
      // shorter than the time between two polls, so they do not pile up on a server that hangs
      const loaded = await $fetch<State>('/api/admin/state', { timeout: 8000, retry: 0 })
      if (sent < shown) return
      shown = sent
      state.value = loaded
      clockOffset.value = loaded.now - Date.now()
      loadError.value = ''
    }
    catch (error) {
      if ((error as FailedCall).status === 401) await navigateTo('/login', { external: true })
      else if (sent >= shown) loadError.value = reasonOf(error)
    }
  }

  function showConfig(config: Config) {
    shown = ++steps
    state.value!.config = config
  }

  // one after the other, in the browser only: none starts from a config another is about to replace
  function write(task: () => Promise<boolean>) {
    writes.value++
    const run = queue.then(task).finally(() => writes.value--)
    queue = run.catch(() => {})
    return run
  }

  async function putConfig(change: (config: Config) => unknown, retry: boolean): Promise<boolean> {
    const config = structuredClone(toRaw(state.value!.config))
    if (change(config) === false) return false
    try {
      const saved = await $fetch<Config>('/api/admin/config', { method: 'PUT', body: config, timeout: WRITE_TIMEOUT })
      // a load that was answered meanwhile can already have a later one
      if (saved.revision >= state.value!.config.revision) showConfig(saved)
      return true
    }
    catch (error) {
      const { status, data } = error as FailedCall
      if (status === 409 && data?.config) {
        showConfig(data.config)
        if (retry) return putConfig(change, false)
      }
      await failed(error)
      return false
    }
  }

  /**
   * Saves a changed copy of the config, after the saves that are under way. `change` looks things up by id: it runs
   * again on the latest config when another tab saved first. It returns `false` to save nothing, and says why itself.
   */
  const saveConfig = (change: (config: Config) => unknown) => write(async () => state.value ? putConfig(change, true) : false)

  const call = (url: string, method: 'POST' | 'PUT' | 'DELETE', body?: object) => write(async () => {
    try {
      await $fetch(url, { method, body, timeout: WRITE_TIMEOUT })
    }
    catch (error) {
      await failed(error)
      return false
    }
    // what was asked before this write is out of date
    shown = ++steps
    await load()
    return true
  })

  const setPairing = (open: boolean) => call('/api/admin/pairing', 'POST', { open })
  const updateDevice = (id: string, update: DeviceUpdate) => call(`/api/admin/devices/${encodeURIComponent(id)}`, 'PUT', update)
  const removeDevice = (id: string) => call(`/api/admin/devices/${encodeURIComponent(id)}`, 'DELETE')
  const acceptDevice = (id: string) => call(`/api/admin/devices/${encodeURIComponent(id)}/accept`, 'POST')
  const dismissNotices = () => call('/api/admin/notices', 'DELETE')
  const startOver = (file: string) => call('/api/admin/notices/start-over', 'POST', { file })

  /** The name and icon of a playlist ref, for lists. `note` says why it has no image. */
  function describe(ref: string) {
    const config = state.value?.config
    if (ref === CLOUD_REF) return { name: 'trmnl.com playlist', detail: 'The next screen of the device on trmnl.com', icon: 'i-lucide-cloud' }
    const screen = config?.screens.find(screen => screenRef(screen.id) === ref)
    if (screen) {
      const type = state.value?.types[screen.type]
      const note = unavailableNote(screen)
      return { name: screen.name, detail: note || type?.label || screen.type, icon: type?.icon || 'i-lucide-file-code', note }
    }
    const mashup = config?.mashups.find(mashup => mashupRef(mashup.id) === ref)
    if (mashup) return { name: mashup.name, detail: 'Mashup', icon: 'i-lucide-layout-grid' }
    if (ref === 'welcome') return { name: 'Welcome screen', detail: 'Its playlist is empty', icon: 'i-lucide-hand' }
    if (ref === 'unavailable') return { name: 'Source unavailable', detail: 'No entry of its playlist can be shown', icon: 'i-lucide-cloud-off' }
    return { name: 'Removed', detail: ref, icon: 'i-lucide-circle-help', note: 'Removed' }
  }

  return {
    state, loadError, clockOffset, saving, refresh: load, saveConfig, changedElsewhere, setPairing,
    updateDevice, removeDevice, acceptDevice, dismissNotices, startOver, describe,
  }
}

/** What stands in for the image of a screen whose file is not in this build. */
export const unavailableNote = (screen: ScreenInstance) => (screen.unavailable ? `${screen.type}: not in this build` : undefined)

/** Address of the image a device would get for something saved. `version` is the revision of the config, or a date. */
export const previewOf = (ref: string, version: number | string, device?: string) =>
  `/api/admin/preview?ref=${encodeURIComponent(ref)}${device ? `&device=${encodeURIComponent(device)}` : ''}&v=${encodeURIComponent(version)}`

/** The image a device would get for a screen with settings that are not saved. */
export const previewDraft = (type: string, settings: ScreenSettings) =>
  $fetch<Blob, string>(`/api/admin/preview?type=${encodeURIComponent(type)}`, { method: 'POST', body: settings, responseType: 'blob' })

let queue: Promise<unknown> = Promise.resolve()
// loads do not wait for the writes: `steps` numbers both, and an answer older than what is `shown` is dropped
let steps = 0
let shown = 0

function reasonOf(error: unknown) {
  const { status, data } = error as FailedCall
  return data?.message || (status ? `The server answered ${status}.` : 'The server did not answer.')
}
