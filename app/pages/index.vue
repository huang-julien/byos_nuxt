<script setup lang="ts">
import { MAX_CLOUD_KEY_LENGTH, MAX_NAME_LENGTH, playlistOrDefault } from '#shared/byos'
import type { Device } from '#shared/byos'

const { state, clockOffset, saving, refresh, setPairing, updateDevice, removeDevice, acceptDevice, describe } = useByos()

const origin = ref('')
const browserNow = ref(Date.now())
// every date here comes from the server: they are compared with its clock
const now = computed(() => browserNow.value + clockOffset.value)
let clock: ReturnType<typeof setInterval> | undefined
let poll: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  origin.value = window.location.origin
  clock = setInterval(() => browserNow.value = Date.now(), 1000)
  // a device that pairs or asks for a screen shows up without a reload
  poll = setInterval(() => {
    if (document.visibilityState === 'visible') refresh()
  }, 10000)
})
onUnmounted(() => {
  clearInterval(clock)
  clearInterval(poll)
})

const pairingLeft = computed(() => {
  const until = state.value?.pairingUntil
  const seconds = until ? Math.round((Date.parse(until) - now.value) / 1000) : 0
  return seconds > 0 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : ''
})

const pending = computed(() => state.value!.devices.filter(device => device.pending))
const accepted = computed(() => state.value!.devices.filter(device => !device.pending))

const playlists = computed(() => state.value!.config.playlists.map(playlist => ({
  label: playlist.id === state.value!.config.defaultPlaylist ? `${playlist.name} (default)` : playlist.name,
  value: playlist.id,
})))
const playlistOf = (device: Device) => playlistOrDefault(state.value!.config, device.playlist).id

// what is typed, until it is saved
const names = reactive<Record<string, string>>({})
const keys = reactive<Record<string, string>>({})

async function rename(device: Device) {
  const name = names[device.id]
  if (name !== undefined && name.trim() !== device.name && !await updateDevice(device.id, { name })) return
  if (names[device.id] === name) delete names[device.id]
}
async function saveKey(device: Device, cloudKey: string) {
  if (await updateDevice(device.id, { cloudKey })) delete keys[device.id]
}

const removing = ref<Device>()
const nameOf = (device: Device) => device.name || device.status?.friendlyId || device.id
async function remove() {
  if (removing.value && await removeDevice(removing.value.id)) removing.value = undefined
}
</script>

<template>
  <section class="space-y-6">
    <PageHeader title="Devices" description="The TRMNL devices that get their screens from this server.">
      <UButton v-if="!pairingLeft" label="Pair a device" icon="i-lucide-plus" @click="setPairing(true)" />
      <UButton v-else label="Stop pairing" icon="i-lucide-square" color="neutral" variant="outline" @click="setPairing(false)" />
    </PageHeader>

    <PairingAlert v-if="pairingLeft" :left="pairingLeft" :origin="origin" />

    <EmptyState v-if="!state!.devices.length && !pairingLeft" icon="i-lucide-monitor-off" title="No device yet">
      Open pairing, then point your TRMNL at this server from its Wi-Fi setup screen.
    </EmptyState>

    <PendingDevice
      v-for="device in pending"
      :id="device.id"
      :key="device.id"
      :friendly-id="device.status?.friendlyId"
      :disabled="saving"
      @accept="acceptDevice(device.id)"
      @refuse="removing = device"
    />

    <UCard v-for="device in accepted" :key="device.id">
      <div class="grid gap-6 md:grid-cols-[18rem_1fr]">
        <div class="space-y-1.5">
          <ScreenPreview
            :src="device.status?.showing ? previewOf(device.status.showing, device.status.seen, device.id) : undefined"
            :note="device.status?.showing && describe(device.status.showing).note"
            :alt="`What ${device.name || device.id} shows`"
          />
          <p v-if="device.status?.showing" class="truncate text-xs text-muted">
            Showing: {{ describe(device.status.showing).name }}
          </p>
        </div>

        <div class="min-w-0 space-y-5">
          <div class="flex flex-wrap items-start gap-3">
            <UFormField label="Name" class="min-w-40 flex-1">
              <UInput
                :model-value="names[device.id] ?? device.name"
                :placeholder="device.status?.friendlyId || 'Living room'"
                :maxlength="MAX_NAME_LENGTH"
                class="w-full"
                @update:model-value="names[device.id] = String($event)"
                @blur="rename(device)"
                @keydown.enter="($event.target as HTMLInputElement).blur()"
              />
            </UFormField>
            <UFormField label="Playlist" class="min-w-40 flex-1">
              <USelect
                :model-value="playlistOf(device)"
                :items="playlists"
                class="w-full"
                @update:model-value="updateDevice(device.id, { playlist: String($event) })"
              />
            </UFormField>
          </div>

          <DeviceStatus :id="device.id" :status="device.status" :now="now" />

          <details class="text-sm">
            <summary class="w-fit cursor-pointer rounded-sm text-muted hover:text-highlighted">
              trmnl.com playlist: {{ device.hasCloudKey ? 'key saved' : 'not set up' }}
            </summary>
            <div class="mt-2 space-y-2">
              <p class="text-muted">
                With the API key this device has on trmnl.com (its settings there, "Device credentials"), the
                "trmnl.com playlist" entry of a playlist shows the screens you set up there.
              </p>
              <div class="flex flex-wrap gap-2">
                <UInput
                  v-model="keys[device.id]"
                  type="password"
                  autocomplete="off"
                  aria-label="Device API key of trmnl.com"
                  :maxlength="MAX_CLOUD_KEY_LENGTH"
                  :placeholder="device.hasCloudKey ? 'Saved. Type a new key to replace it' : 'Device API key'"
                  class="min-w-56 flex-1"
                />
                <UButton label="Save key" :disabled="saving || !keys[device.id]" @click="saveKey(device, keys[device.id] || '')" />
                <UButton v-if="device.hasCloudKey" label="Remove key" color="neutral" variant="outline" :disabled="saving" @click="saveKey(device, '')" />
              </div>
            </div>
          </details>

          <details v-if="device.logs.length" class="text-sm">
            <summary class="w-fit cursor-pointer rounded-sm text-muted hover:text-highlighted">Logs sent by the device ({{ device.logs.length }})</summary>
            <ul class="mt-2 max-h-64 space-y-1 overflow-auto font-mono text-xs">
              <li v-for="(log, index) in device.logs" :key="index" class="rounded-md bg-elevated p-2.5">
                <span class="text-muted">{{ new Date(log.at).toLocaleString() }}</span>
                <span class="block break-words whitespace-pre-wrap">{{ log.entry.message ?? log.entry.log_message ?? JSON.stringify(log.entry) }}</span>
              </li>
            </ul>
          </details>

          <div class="flex justify-end">
            <UButton label="Remove" icon="i-lucide-trash-2" color="error" variant="ghost" size="sm" @click="removing = device" />
          </div>
        </div>
      </div>
    </UCard>

    <ConfirmModal
      :title="removing && `${removing.pending ? 'Refuse' : 'Remove'} ${nameOf(removing)}?`"
      :description="removing?.pending
        ? 'It is removed from this server with its key. To let it in later, open pairing and reset the device by holding its button for 15 seconds.'
        : 'It stops getting screens from this server. To bring it back, open pairing and reset the device by holding its button for 15 seconds: it registers again, with a new key.'"
      :label="removing?.pending ? 'Refuse' : 'Remove'"
      :loading="saving"
      @confirm="remove"
      @close="removing = undefined"
    />
  </section>
</template>
