<script setup lang="ts">
// A kind of screen that can be added: a button that starts setting one up
defineProps<{ label: string, description: string, icon: string }>()
</script>

<template>
  <button type="button" class="card-button flex items-start gap-4 p-4">
    <span class="grid size-9 flex-none place-items-center rounded-lg bg-primary/10 text-primary">
      <UIcon :name="icon" class="size-5" />
    </span>
    <span class="min-w-0">
      <span class="block font-medium text-highlighted">{{ label }}</span>
      <span class="mt-1 block text-sm text-muted">{{ description }}</span>
    </span>
  </button>
</template>
