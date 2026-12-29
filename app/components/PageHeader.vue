<script setup lang="ts">
defineProps<{ title: string, description?: string }>()
</script>

<template>
  <UPageHeader :title="title" :description="description">
    <template v-if="$slots.default" #links>
      <slot />
    </template>
  </UPageHeader>
</template>
