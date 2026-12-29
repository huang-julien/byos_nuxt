<script setup lang="ts">
// What a list shows while it is empty: what is missing, and how to get it
defineProps<{ icon: string, title: string }>()
</script>

<template>
  <UEmpty :icon="icon" :title="title" size="lg" class="py-12">
    <template #description>
      <slot />
    </template>
  </UEmpty>
</template>
