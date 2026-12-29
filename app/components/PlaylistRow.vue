<script setup lang="ts">
// An entry of a playlist: what it shows, for how long, and the buttons that move or remove it
defineProps<{
  name: string
  detail: string
  /** Address of the image a device would get. */
  preview?: string
  /** Says why there can be no image, in its place. */
  note?: string
  /** The slot for the playlist of trmnl.com: it has no image, and trmnl.com decides how long it stays. */
  cloud?: boolean
  /** `null`: the default duration. */
  minutes: number | null
  defaultMinutes: number
  first?: boolean
  last?: boolean
}>()

const emit = defineEmits<{
  'update:minutes': [minutes: number | null]
  'move': [by: -1 | 1]
  'remove': []
}>()

function change(value: string) {
  const minutes = Number(value)
  emit('update:minutes', value === '' || !Number.isFinite(minutes) ? null : minutes)
}
</script>

<template>
  <li class="flex flex-wrap items-center gap-4 p-4">
    <div class="w-28 flex-none">
      <ScreenPreview v-if="!cloud" :src="preview" :alt="name" :note="note" />
      <div v-else class="grid aspect-[5/3] place-items-center rounded-md bg-elevated ring ring-default text-muted">
        <UIcon name="i-lucide-cloud" class="size-6" />
      </div>
    </div>
    <div class="min-w-32 flex-1">
      <p class="truncate font-medium text-highlighted">{{ name }}</p>
      <p class="truncate text-sm text-muted">{{ detail }}</p>
    </div>
    <UFormField v-if="!cloud" label="Minutes" class="w-28">
      <UInput
        type="number"
        :model-value="minutes === null ? '' : String(minutes)"
        :placeholder="String(defaultMinutes)"
        min="1"
        max="1440"
        @change="change(($event.target as HTMLInputElement).value)"
      />
    </UFormField>
    <p v-else class="w-28 text-xs text-muted">As long as trmnl.com says</p>
    <div class="ml-auto flex gap-1">
      <UButton data-move="-1" icon="i-lucide-arrow-up" color="neutral" variant="ghost" :disabled="first" :aria-label="`Move ${name} up`" @click="emit('move', -1)" />
      <UButton data-move="1" icon="i-lucide-arrow-down" color="neutral" variant="ghost" :disabled="last" :aria-label="`Move ${name} down`" @click="emit('move', 1)" />
      <UButton icon="i-lucide-x" color="error" variant="ghost" :aria-label="`Remove ${name} from the playlist`" @click="emit('remove')" />
    </div>
  </li>
</template>
