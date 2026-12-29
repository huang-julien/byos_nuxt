<script setup lang="ts">
import type { ConnectionType, SavedConnection } from '#byos'

// Adds or edits a connection: it is open while it has one
const props = defineProps<{
  type?: ConnectionType
  /** What the editor started from. Missing for a new one. */
  saved?: SavedConnection
  /** Set when it was changed elsewhere, or deleted: then it has no `stored`. */
  conflict?: { stored?: SavedConnection }
  /** It is being saved. */
  loading?: boolean
}>()
const connection = defineModel<SavedConnection>()
const emit = defineEmits<{ save: [], reload: [], overwrite: [] }>()

const hasPassword = computed(() => props.type?.fields.some(field => field.type === 'password'))
const form = useTemplateRef('form')
async function overwrite() {
  const isDeleted = !props.conflict?.stored
  emit('overwrite')
  await nextTick()
  // checked like any other save: a password can be missing now
  if (!isDeleted) form.value?.$el.requestSubmit()
}

// the title stays while the modal fades out
const title = ref('')
watch(() => connection.value && (props.saved ? `Edit ${props.saved.name}` : `New connection: ${props.type?.label}`), (next) => {
  title.value = next || title.value
}, { immediate: true })
</script>

<template>
  <UModal
    :open="Boolean(connection)"
    :title="title"
    description="Entered once, for all the screens that use it."
    :dismissible="!loading"
    :close="{ disabled: loading }"
    @update:open="connection = undefined"
  >
    <template #body>
      <UAlert
        v-if="conflict"
        role="alert"
        class="mb-6"
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        :title="conflict.stored ? 'Changed somewhere else' : 'Deleted somewhere else'"
        :description="conflict.stored
          ? 'This connection was saved in another tab since you opened it. Nothing is saved yet: reload that version, or overwrite it with yours.'
          : `This connection was deleted in another tab since you opened it.${hasPassword ? ' To add it again, enter its password again.' : ''}`"
        :actions="[
          { label: conflict.stored ? 'Reload' : 'Close', color: 'neutral', variant: 'outline', disabled: loading, onClick: () => emit('reload') },
          { label: conflict.stored ? 'Overwrite' : 'Add it again', color: 'warning', variant: 'outline', disabled: loading, onClick: overwrite },
        ]"
      />
      <ConnectionForm v-if="connection" id="connection-form" ref="form" v-model="connection" :disabled="loading" :fields="type?.fields || []" :saved="saved?.settings" @save="emit('save')" />
    </template>
    <template #footer>
      <span class="flex-1" />
      <UButton label="Cancel" color="neutral" variant="outline" :disabled="loading" @click="connection = undefined" />
      <UButton type="submit" form="connection-form" :label="saved ? 'Save' : 'Add connection'" :loading="loading" :disabled="Boolean(conflict)" />
    </template>
  </UModal>
</template>
