<script setup lang="ts">
import { CLOUD_REF, MAX_NAME_LENGTH, mashupRef, newId, playlistOrDefault, screenRef } from '#shared/byos'
import type { Playlist, PlaylistItem, PlaylistRef } from '#shared/byos'

const { state, saving, saveConfig, changedElsewhere, describe } = useByos()
const config = computed(() => state.value!.config)

const selected = ref('')
const playlist = computed(() => playlistOrDefault(config.value, selected.value))
const isDefault = computed(() => playlist.value.id === config.value.defaultPlaylist)
const usedBy = computed(() => state.value!.devices.filter(device =>
  !device.pending && playlistOrDefault(config.value, device.playlist).id === playlist.value.id))

/** Changes the playlist that is open. */
const change = (edit: (playlist: Playlist) => unknown) => {
  const { id } = playlist.value
  return saveConfig((config) => {
    const target = config.playlists.find(p => p.id === id)
    return target ? edit(target) : changedElsewhere()
  })
}
/** Changes one of its entries, wherever the saves before this one left it. */
const changeItem = (id: string, edit: (items: PlaylistItem[], index: number) => unknown) => change(({ items }) => {
  const index = items.findIndex(item => item.id === id)
  return index >= 0 ? edit(items, index) : changedElsewhere()
})

async function addPlaylist() {
  const id = newId()
  if (await saveConfig(config => config.playlists.push({ id, name: `Playlist ${config.playlists.length + 1}`, items: [] }))) {
    selected.value = id
  }
}

const removing = ref<Playlist>()
async function removePlaylist() {
  const id = removing.value?.id
  if (id && await saveConfig(config => config.playlists = config.playlists.filter(p => p.id !== id))) removing.value = undefined
}

const names = reactive<Record<string, string>>({})
async function rename({ id, name: saved }: Playlist) {
  const name = names[id]
  if (name?.trim() && name !== saved && !await change(playlist => playlist.name = name)) return
  if (names[id] === name) delete names[id]
}

// everything a playlist can hold, grouped for the "Add" menu
const available = computed(() => ([
  config.value.screens.filter(screen => !screen.unavailable).map(screen => screenRef(screen.id)),
  config.value.mashups.map(mashup => mashupRef(mashup.id)),
  [CLOUD_REF],
] satisfies PlaylistRef[][]).filter(group => group.length).map(group => group.map((ref) => {
  const { name, detail, icon } = describe(ref)
  return { label: name === detail ? name : `${name} · ${detail}`, icon, onSelect: () => change(playlist => playlist.items.push({ id: newId(), ref, minutes: null })) }
})))

async function move(id: string, by: number) {
  await changeItem(id, (items, index) => {
    const [item] = items.splice(index, 1)
    items.splice(Math.max(0, index + by), 0, item!)
  })
  await nextTick()
  focusMove(id, by)
}
const setMinutes = (id: string, minutes: number | null) => changeItem(id, (items, index) => items[index]!.minutes = minutes)
const removeItem = (id: string) => change(playlist => playlist.items = playlist.items.filter(item => item.id !== id))

/** Gives the focus back to the row that moved: it is lost when the row is put elsewhere, or its button disabled. */
function focusMove(id: string, by: number) {
  const focused = document.activeElement
  if (focused && focused !== document.body && !focused.matches(':disabled')) return
  const buttons = [...document.querySelectorAll<HTMLButtonElement>(`#item-${id} [data-move]:enabled`)]
  const button = buttons.find(button => button.dataset.move === String(by)) || buttons[0]
  button?.focus()
}
</script>

<template>
  <section class="space-y-6">
    <PageHeader title="Playlists" description="What a device shows, in order. Each time it wakes up, it gets the next entry.">
      <UButton label="New playlist" icon="i-lucide-plus" color="neutral" variant="outline" :disabled="saving" @click="addPlaylist" />
    </PageHeader>

    <div v-if="config.playlists.length > 1" role="group" aria-label="Playlist to edit" class="flex flex-wrap gap-1.5">
      <UButton
        v-for="item in config.playlists"
        :key="item.id"
        :label="item.id === config.defaultPlaylist ? `${item.name} (default)` : item.name"
        :aria-pressed="item.id === playlist.id"
        :icon="item.id === playlist.id ? 'i-lucide-check' : undefined"
        :color="item.id === playlist.id ? 'primary' : 'neutral'"
        :variant="item.id === playlist.id ? 'soft' : 'ghost'"
        @click="selected = item.id"
      />
    </div>

    <UCard>
      <div class="space-y-6">
        <div class="flex flex-wrap items-start gap-4">
          <UFormField label="Name" class="min-w-40 flex-1">
            <UInput
              :model-value="names[playlist.id] ?? playlist.name"
              :maxlength="MAX_NAME_LENGTH"
              class="w-full"
              @update:model-value="names[playlist.id] = String($event)"
              @blur="rename(playlist)"
              @keydown.enter="($event.target as HTMLInputElement).blur()"
            />
          </UFormField>
          <UFormField label="Default duration" help="Minutes a screen stays, for all playlists.">
            <UInputNumber
              :model-value="config.minutes"
              :min="1"
              :max="1440"
              class="w-32"
              @update:model-value="saveConfig(config => config.minutes = Number($event) || 5)"
            />
          </UFormField>
        </div>

        <p class="text-sm text-muted">
          <template v-if="usedBy.length">Shown on {{ usedBy.map(device => device.name || device.id).join(', ') }}.</template>
          <template v-else>No device shows this playlist.</template>
          <template v-if="isDefault"> A device shows this one unless you give it another on the Devices page.</template>
        </p>

        <ol v-if="playlist.items.length" class="divide-y divide-default rounded-lg ring ring-default">
          <PlaylistRow
            v-for="(item, index) in playlist.items"
            :id="`item-${item.id}`"
            :key="item.id"
            :name="describe(item.ref).name"
            :detail="describe(item.ref).detail"
            :preview="previewOf(item.ref, config.revision)"
            :note="describe(item.ref).note"
            :cloud="item.ref === CLOUD_REF"
            :minutes="item.minutes"
            :default-minutes="config.minutes"
            :first="!index"
            :last="index === playlist.items.length - 1"
            @update:minutes="setMinutes(item.id, $event)"
            @move="move(item.id, $event)"
            @remove="removeItem(item.id)"
          />
        </ol>
        <div v-else class="rounded-lg border border-dashed border-accented px-4 py-12 text-center text-sm text-muted">
          This playlist is empty: its devices show a welcome screen.
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3">
          <UDropdownMenu :items="available">
            <UButton label="Add to the playlist" icon="i-lucide-plus" trailing-icon="i-lucide-chevron-down" />
          </UDropdownMenu>
          <p v-if="!config.screens.length" class="text-sm text-muted">
            <NuxtLink to="/screens" class="font-medium text-primary">Set up a screen</NuxtLink> first, then add it here.
          </p>
          <UButton
            v-if="!isDefault"
            label="Delete playlist"
            icon="i-lucide-trash-2"
            color="error"
            variant="ghost"
            @click="removing = playlist"
          />
        </div>
      </div>
    </UCard>

    <ConfirmModal
      :title="removing && `Delete ${removing.name}?`"
      description="Its devices show the default playlist instead. The screens and mashups in it stay."
      label="Delete"
      :loading="saving"
      @confirm="removePlaylist"
      @close="removing = undefined"
    />
  </section>
</template>
