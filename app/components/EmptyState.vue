<script setup lang="ts">
defineProps<{ icon: string, title: string }>()
</script>

<template>
  <UEmpty :icon="icon" :title="title" size="lg" class="py-12">
    <template #description>
      <slot />
    </template>
  </UEmpty>
</template>
