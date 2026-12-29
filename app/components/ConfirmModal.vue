<script setup lang="ts">
// Asks before something is deleted: it is open while it has a title
const props = defineProps<{
  /** What is asked, such as `Delete Paris?`. */
  title?: string
  /** What else goes with it. */
  description: string
  /** What the button that does it says. */
  label: string
  /** It is being done: it cannot be asked again, or cancelled. */
  loading?: boolean
}>()
const emit = defineEmits<{ confirm: [], close: [] }>()

// the title stays while the modal fades out
const shown = ref('')
watch(() => props.title, title => shown.value = title || shown.value, { immediate: true })
</script>

<template>
  <UModal :open="Boolean(title)" :title="shown" :description="description" :dismissible="!loading" :close="{ disabled: loading }" @update:open="emit('close')">
    <template #footer>
      <UButton label="Cancel" color="neutral" variant="outline" :disabled="loading" @click="emit('close')" />
      <UButton :label="label" color="error" :loading="loading" @click="emit('confirm')" />
    </template>
  </UModal>
</template>
