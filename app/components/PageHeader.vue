<script setup lang="ts">
// The title of a page of the dashboard, with its actions on the right
defineProps<{ title: string, description?: string }>()
</script>

<template>
  <UPageHeader :title="title" :description="description">
    <template v-if="$slots.default" #links>
      <slot />
    </template>
  </UPageHeader>
</template>
