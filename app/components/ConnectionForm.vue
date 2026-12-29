<script setup lang="ts">
import { MAX_NAME_LENGTH } from '#byos'
import type { SavedConnection, ScreenField, ScreenSettings } from '#byos'

// The name of a connection, and the form of its type
defineProps<{
  fields: ScreenField[]
  /** The settings as they were saved, for a connection that was. */
  saved?: ScreenSettings
  /** It is being saved. */
  disabled?: boolean
}>()
const connection = defineModel<SavedConnection>({ required: true })
const emit = defineEmits<{ save: [] }>()
</script>

<template>
  <form @submit.prevent="emit('save')">
    <fieldset class="min-w-0 space-y-4" :disabled="disabled">
      <UFormField label="Name" help="How screens list it." required>
        <UInput v-model="connection.name" required :maxlength="MAX_NAME_LENGTH" class="w-full" />
      </UFormField>
      <ScreenSettingsForm v-if="fields.length" v-model="connection.settings" :fields="fields" :saved="saved" />
    </fieldset>
  </form>
</template>
