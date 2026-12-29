<script setup lang="ts">
// a header with the main action of its page
defineProps<{ title: string, description?: string }>()
</script>

<template>
  <PageHeader :title="title" :description="description">
    <UButton label="Pair a device" icon="i-lucide-plus" />
  </PageHeader>
</template>
