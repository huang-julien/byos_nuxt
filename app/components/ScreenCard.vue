<script setup lang="ts">
// A screen that was set up, in the grid of the Screens page: a button that opens it
defineProps<{
  name: string
  /** Its kind, and where it is used. */
  detail: string
  icon: string
  /** Address of the image a device would get. */
  preview?: string
  /** Says why there can be no image, in its place. */
  note?: string
}>()
</script>

<template>
  <button type="button" class="card-button min-w-0 p-4">
    <ScreenPreview :src="preview" :alt="name" :note="note" />
    <span class="mt-4 flex items-center gap-2">
      <UIcon :name="icon" class="size-4 flex-none text-muted" />
      <span class="truncate font-medium text-highlighted">{{ name }}</span>
    </span>
    <span class="mt-1 block truncate text-sm text-muted">{{ detail }}</span>
  </button>
</template>
