<script setup lang="ts">
defineProps<{ title: string, description?: string }>()
</script>

<template>
  <PageHeader :title="title" :description="description">
    <UButton label="Pair a device" icon="i-lucide-plus" />
  </PageHeader>
</template>
