<script setup lang="ts">
import { MAX_NAME_LENGTH, defaultSettings, dropLostSecrets, mashupSlots, maskSecrets, movedAddress, newId, playlistOrDefault, screenRef } from '#byos'
import type { ScreenInstance } from '#byos'

const { state, saving, saveConfig } = useByos()
const config = computed(() => state.value!.config)
const types = computed(() => state.value!.types)

// the screen in the editor: a copy, saved as a whole
const draft = ref<ScreenInstance>()
// what the editor started from: `undefined` when it was not saved yet
const original = ref<ScreenInstance>()
// set when another tab changed the screen, or deleted it: then it has no `stored`
const conflict = ref<{ stored?: ScreenInstance }>()
const isNew = ref(false)
const addToPlaylist = ref(true)
const type = computed(() => (draft.value ? types.value[draft.value.type] : undefined))
const hasPassword = computed(() => type.value?.fields.some(field => field.type === 'password'))

function create(name: string) {
  draft.value = {
    id: newId(),
    type: name,
    name: types.value[name]?.label || name,
    settings: defaultSettings(types.value[name]?.fields || []),
  }
  original.value = undefined
  conflict.value = undefined
  isNew.value = true
  addToPlaylist.value = true
}
function edit(screen: ScreenInstance) {
  draft.value = structuredClone(toRaw(screen))
  original.value = structuredClone(toRaw(screen))
  conflict.value = undefined
  isNew.value = false
}

// the preview follows the form, a moment after the last key
const preview = ref<string>()
const previewFailed = ref(false)
const needsPassword = computed(() => {
  const fields = type.value?.fields || []
  const saved = original.value?.settings
  return Boolean(draft.value && saved && movedAddress(fields, saved, draft.value.settings)
    && fields.some(field => field.type === 'password' && draft.value!.settings[field.key] === true))
})
let timer: ReturnType<typeof setTimeout> | undefined
// only the answer to the last request is shown
let drawing = 0
watch(draft, (screen, previous) => {
  clearTimeout(timer)
  const current = ++drawing
  if (!screen || screen.unavailable || needsPassword.value) return showPreview()
  timer = setTimeout(async () => {
    const image = await previewDraft(screen).catch(() => undefined)
    if (current === drawing) showPreview(image, !image)
  }, screen === previous ? 600 : 0)
}, { deep: true })
onUnmounted(() => {
  clearTimeout(timer)
  drawing++
  showPreview()
})

function showPreview(image?: Blob, failed = false) {
  if (preview.value) URL.revokeObjectURL(preview.value)
  preview.value = image && URL.createObjectURL(image)
  previewFailed.value = failed
}

async function save() {
  const edited = draft.value
  if (!edited) return
  const screen = structuredClone(toRaw(edited))
  const saved = await saveConfig((config) => {
    const index = config.screens.findIndex(item => item.id === screen.id)
    const stored = config.screens[index]
    // it can also be this change, from a save the server did not answer
    if (!isSame(stored, original.value) && !isSame(stored, screen)) {
      if (draft.value === edited) conflict.value = { stored }
      return false
    }
    if (stored) config.screens[index] = screen
    else {
      config.screens.push(screen)
      if (isNew.value && addToPlaylist.value) playlistOrDefault(config).items.push({ id: newId(), ref: screenRef(screen.id), minutes: null })
    }
  })
  if (saved && draft.value === edited) draft.value = undefined
}

const form = useTemplateRef('form')
async function overwrite() {
  original.value = conflict.value?.stored
  if (draft.value) dropLostSecrets(type.value?.fields || [], draft.value.settings, original.value?.settings)
  conflict.value = undefined
  if (!original.value) return
  await nextTick()
  // checked like any other save: a password can be missing now
  form.value?.requestSubmit()
}
function reload() {
  if (conflict.value?.stored) edit(conflict.value.stored)
  else draft.value = undefined
}

function isSame(a?: ScreenInstance, b?: ScreenInstance) {
  // the server trims the name, and only says whether a password is set
  const settings = (screen: ScreenInstance) => maskSecrets(types.value[screen.type]?.fields || [], screen.settings)
  const text = (screen?: ScreenInstance) => screen && JSON.stringify({ ...screen, name: screen.name.trim(), settings: settings(screen) })
  return text(a) === text(b)
}

// a connection added from the form is saved at once, and chosen in the screen it was added from
const connections = useConnectionEditor()
const { draft: newConnection, original: savedConnection, conflict: connectionConflict, type: connectionType } = connections
const connectionTypes = Object.keys(useConnectionTypes())
let choose: ((id: string) => void) | undefined
function addConnection(key: string, name: string) {
  const screen = draft.value
  choose = (id) => {
    if (screen) screen.settings[key] = id
  }
  connections.create(name)
}
async function saveConnection() {
  const chosen = choose
  const id = await connections.save()
  if (id) chosen?.(id)
}

const removing = ref<ScreenInstance>()
async function remove() {
  const id = removing.value?.id
  if (id && await saveConfig(config => config.screens = config.screens.filter(screen => screen.id !== id))) {
    removing.value = undefined
    draft.value = undefined
  }
}

const usage = (screen: ScreenInstance) => {
  const playlists = config.value.playlists.filter(playlist => playlist.items.some(item => item.ref === screenRef(screen.id))).length
  const mashups = config.value.mashups.filter(mashup => mashup.parts.slice(0, mashupSlots(mashup.layout).length).includes(screen.id)).length
  const parts = [playlists && `${playlists} playlist${playlists > 1 ? 's' : ''}`, mashups && `${mashups} mashup${mashups > 1 ? 's' : ''}`].filter(Boolean)
  return parts.length ? `In ${parts.join(' and ')}` : 'Not in a playlist'
}
</script>

<template>
  <section class="space-y-6">
    <PageHeader title="Screens" description="The screens you set up. Add them to a playlist, or combine them in a mashup." />

    <div v-if="config.screens.length" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <ScreenCard
        v-for="screen in config.screens"
        :key="screen.id"
        :name="screen.name"
        :detail="`${unavailableNote(screen) || types[screen.type]?.label} · ${usage(screen)}`"
        :icon="types[screen.type]?.icon || 'i-lucide-file-code'"
        :preview="previewOf(screenRef(screen.id), config.revision)"
        :note="unavailableNote(screen)"
        @click="edit(screen)"
      />
    </div>

    <UCard>
      <template #header>
        <h2 class="text-lg text-highlighted">Add a screen</h2>
      </template>
      <div class="grid gap-4 sm:grid-cols-2">
        <ScreenTypeCard
          v-for="(item, name) in types"
          :key="name"
          :label="item.label"
          :description="item.description"
          :icon="item.icon"
          @click="create(String(name))"
        />
      </div>
      <template #footer>
        <p class="text-sm text-muted">
          Your own screen is a Vue file in <code>screens/</code>: it shows up here after a new build, or a restart of <code>pnpm dev</code>.
        </p>
      </template>
    </UCard>

    <UModal
      :open="Boolean(draft)"
      :title="!original ? `Add ${type?.label}` : draft?.unavailable ? draft.name : `Edit ${draft?.name}`"
      :description="draft && unavailableNote(draft) || type?.description"
      :ui="{ content: 'max-w-3xl' }"
      @update:open="draft = undefined"
    >
      <template #body>
        <UAlert
          v-if="conflict"
          role="alert"
          class="mb-6"
          color="warning"
          variant="subtle"
          icon="i-lucide-triangle-alert"
          :title="conflict.stored ? 'Changed somewhere else' : 'Deleted somewhere else'"
          :description="conflict.stored
            ? 'This screen was saved in another tab since you opened it. Nothing is saved yet: reload that version, or overwrite it with yours.'
            : `This screen was deleted in another tab since you opened it. If you add it again, it is not in a playlist or a mashup${hasPassword ? ', and its password has to be entered again' : ''}.`"
          :actions="[
            { label: conflict.stored ? 'Reload' : 'Close', color: 'neutral', variant: 'outline', onClick: reload },
            { label: conflict.stored ? 'Overwrite' : 'Add it again', color: 'warning', variant: 'outline', disabled: saving, onClick: overwrite },
          ]"
        />
        <p v-if="draft?.unavailable" class="text-sm text-muted">
          Its settings are kept: it works again once <code>screens/{{ draft.type }}.vue</code> is back in the build. Until then, devices skip it.
        </p>
        <div v-else-if="draft" class="grid gap-6 md:grid-cols-2">
          <form id="screen-form" ref="form" class="space-y-4" @submit.prevent="save">
            <UFormField label="Name" help="How it is listed in the dashboard." required>
              <UInput v-model="draft.name" required :maxlength="MAX_NAME_LENGTH" class="w-full" />
            </UFormField>
            <ScreenSettingsForm
              v-model="draft.settings"
              :fields="type?.fields || []"
              :saved="original?.settings"
              :connections="config.connections"
              :env-connections="state!.envConnections"
              :connection-types="connectionTypes"
              @add-connection="addConnection"
            />
            <UCheckbox v-if="isNew" v-model="addToPlaylist" :label="`Add it to the ${playlistOrDefault(config).name} playlist`" />
          </form>
          <div class="space-y-2">
            <ScreenPreview :src="preview" :failed="previewFailed" :note="needsPassword ? 'Enter the password again to see it' : undefined" :alt="`Preview of ${draft.name}`" />
            <p class="text-xs text-muted">What a device would get, with these settings.</p>
          </div>
        </div>
      </template>
      <template #footer>
        <UButton v-if="original" label="Delete" icon="i-lucide-trash-2" color="error" variant="ghost" @click="removing = draft" />
        <span class="flex-1" />
        <UButton :label="draft?.unavailable ? 'Close' : 'Cancel'" color="neutral" variant="outline" @click="draft = undefined" />
        <UButton v-if="!draft?.unavailable" type="submit" form="screen-form" :label="original ? 'Save' : 'Add screen'" :loading="saving" :disabled="Boolean(conflict)" />
      </template>
    </UModal>

    <ConnectionModal
      v-model="newConnection"
      :type="connectionType"
      :saved="savedConnection"
      :conflict="connectionConflict"
      :loading="saving"
      @save="saveConnection"
      @reload="connections.reload"
      @overwrite="connections.overwrite"
    />
    <ConfirmModal
      :title="removing && `Delete ${removing.name}?`"
      description="It is also removed from playlists and mashups."
      label="Delete"
      :loading="saving"
      @confirm="remove"
      @close="removing = undefined"
    />
  </section>
</template>
