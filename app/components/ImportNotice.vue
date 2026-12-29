<script setup lang="ts">
import type { ImportStatus } from '#byos'

// Says that the data of an earlier app could not be brought over, or what was left out of it, on every page
const props = defineProps<{
  status: ImportStatus
  /** Something is being saved. */
  loading?: boolean
}>()
const emit = defineEmits<{ retry: [], skip: [], dismiss: [] }>()

const isFailed = computed(() => props.status.state === 'failed')
const isAsking = ref(false)
</script>

<template>
  <div>
    <UAlert
      v-if="isFailed"
      role="alert"
      color="error"
      variant="subtle"
      icon="i-lucide-database-zap"
      title="Your existing data could not be imported"
      :actions="[
        { label: 'Try again', color: 'neutral', variant: 'outline', loading: loading && !isAsking, disabled: loading, onClick: () => emit('retry') },
        { label: 'Start without importing', color: 'error', variant: 'outline', disabled: loading, onClick: () => { isAsking = true } },
      ]"
    >
      <template #description>
        <p class="font-medium break-words whitespace-pre-wrap text-highlighted">{{ status.error || 'Unknown error' }}</p>
        <p class="mt-1">Until this is solved, nothing can be shown or saved here, and devices get an error.</p>
      </template>
    </UAlert>
    <UAlert
      v-else-if="status.warnings.length"
      role="alert"
      color="warning"
      variant="subtle"
      icon="i-lucide-triangle-alert"
      title="Your existing data was imported, except for this"
      :actions="[{ label: 'Dismiss', color: 'neutral', variant: 'outline', disabled: loading, onClick: () => emit('dismiss') }]"
    >
      <template #description>
        <ul class="list-disc space-y-1 pl-4">
          <li v-for="(warning, index) in status.warnings" :key="index" class="break-words">{{ warning }}</li>
        </ul>
      </template>
    </UAlert>

    <ConfirmModal
      :title="isFailed && isAsking ? 'Start without importing?' : undefined"
      description="This server starts empty, for good: the old data stays untouched, but it will not be brought over. Screens are set up again, and devices are paired again."
      label="Start without importing"
      :loading="loading"
      @confirm="emit('skip')"
      @close="isAsking = false"
    />
  </div>
</template>
