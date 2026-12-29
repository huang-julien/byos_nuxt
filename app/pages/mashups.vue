<script setup lang="ts">
import { MAX_NAME_LENGTH, mashupRef, mashupSlots, newId, playlistOrDefault } from '#shared/byos'
import type { Mashup } from '#shared/byos'

const { state, saving, saveConfig, changedElsewhere } = useByos()
const config = computed(() => state.value!.config)

// "Nothing" cannot be an empty string: a select has no item for it
const NOTHING = '-'
const screens = computed(() => [
  { label: 'Nothing', value: NOTHING },
  ...config.value.screens.map(screen => ({ label: screen.unavailable ? `${screen.name} (${unavailableNote(screen)})` : screen.name, value: screen.id, disabled: screen.unavailable })),
])

const change = (id: string, edit: (mashup: Mashup) => unknown) =>
  saveConfig((config) => {
    const mashup = config.mashups.find(mashup => mashup.id === id)
    return mashup ? edit(mashup) : changedElsewhere()
  })

const add = () => saveConfig((config) => {
  const id = newId()
  config.mashups.push({ id, name: `Mashup ${config.mashups.length + 1}`, layout: '1Lx2R', parts: ['', '', ''] })
  playlistOrDefault(config).items.push({ id: newId(), ref: mashupRef(id), minutes: null })
})

const names = reactive<Record<string, string>>({})
async function rename(mashup: Mashup) {
  const name = names[mashup.id]
  if (name?.trim() && name !== mashup.name && !await change(mashup.id, mashup => mashup.name = name)) return
  if (names[mashup.id] === name) delete names[mashup.id]
}

const removing = ref<Mashup>()
async function remove() {
  const id = removing.value?.id
  if (id && await saveConfig(config => config.mashups = config.mashups.filter(mashup => mashup.id !== id))) removing.value = undefined
}
</script>

<template>
  <section class="space-y-6">
    <PageHeader title="Mashups" description="Several screens on the display at once, in the layouts of trmnl.com.">
      <UButton label="New mashup" icon="i-lucide-plus" :disabled="saving || !config.screens.length" @click="add" />
    </PageHeader>

    <EmptyState v-if="!config.mashups.length" icon="i-lucide-layout-grid" title="No mashup yet">
      <template v-if="config.screens.length">A new mashup is added to the {{ playlistOrDefault(config).name }} playlist.</template>
      <template v-else><NuxtLink to="/screens" class="font-medium text-primary">Set up a screen</NuxtLink> first: a mashup is made of them.</template>
    </EmptyState>

    <UCard v-for="mashup in config.mashups" :key="mashup.id">
      <div class="grid gap-6 md:grid-cols-[1fr_22rem]">
        <div class="min-w-0 space-y-5">
          <UFormField label="Name">
            <UInput
              :model-value="names[mashup.id] ?? mashup.name"
              :maxlength="MAX_NAME_LENGTH"
              class="w-full"
              @update:model-value="names[mashup.id] = String($event)"
              @blur="rename(mashup)"
              @keydown.enter="($event.target as HTMLInputElement).blur()"
            />
          </UFormField>

          <LayoutPicker :model-value="mashup.layout" @update:model-value="change(mashup.id, mashup => mashup.layout = $event)" />

          <div class="grid gap-3 sm:grid-cols-2">
            <UFormField v-for="(slot, index) in mashupSlots(mashup.layout)" :key="index" :label="slot.label">
              <USelect
                :model-value="mashup.parts[index] || NOTHING"
                :items="screens"
                class="w-full"
                @update:model-value="change(mashup.id, mashup => mashup.parts[index] = $event === NOTHING ? '' : String($event))"
              />
            </UFormField>
          </div>
        </div>

        <div class="space-y-3">
          <ScreenPreview :src="previewOf(mashupRef(mashup.id), config.revision)" :alt="`Preview of ${mashup.name}`" />
          <div class="flex justify-end">
            <UButton label="Delete" icon="i-lucide-trash-2" color="error" variant="ghost" size="sm" @click="removing = mashup" />
          </div>
        </div>
      </div>
    </UCard>

    <ConfirmModal
      :title="removing && `Delete ${removing.name}?`"
      description="It is also removed from playlists. The screens it is made of stay."
      label="Delete"
      :loading="saving"
      @confirm="remove"
      @close="removing = undefined"
    />
  </section>
</template>
