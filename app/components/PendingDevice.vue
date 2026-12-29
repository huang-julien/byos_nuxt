<script setup lang="ts">
// A device that registered while pairing was open, until it is let in or not
defineProps<{
  /** MAC address of the device. */
  id: string
  /** The short id the device shows on its screen. Missing until it asks for one. */
  friendlyId?: string
  /** Something is being saved. */
  disabled?: boolean
}>()
const emit = defineEmits<{ accept: [], refuse: [] }>()
</script>

<template>
  <UCard>
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div class="min-w-0 space-y-2.5">
        <h2 class="text-lg text-highlighted">{{ friendlyId || 'New device' }}</h2>
        <div class="flex flex-wrap gap-1.5">
          <UBadge color="warning" icon="i-lucide-hourglass" label="Waiting for you to accept it" />
          <UBadge icon="i-lucide-fingerprint" :label="id" />
        </div>
        <p class="text-sm text-muted">Accept it once your TRMNL itself says that it is waiting, and only if this is its id or MAC address.</p>
      </div>
      <div class="flex gap-2">
        <UButton label="Refuse" color="error" variant="ghost" :disabled="disabled" :aria-label="`Refuse ${friendlyId || id}`" @click="emit('refuse')" />
        <UButton label="Accept" icon="i-lucide-check" :disabled="disabled" :aria-label="`Accept ${friendlyId || id}`" @click="emit('accept')" />
      </div>
    </div>
  </UCard>
</template>
