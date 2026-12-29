<script setup lang="ts">
import { maxTextLength, movedAddress } from '#byos'
import type { SavedConnection, ScreenField, ScreenSettings } from '#byos'

// The form of a screen, built from its fields in `shared/screens.ts` or `app.config.ts`
const props = defineProps<{
  fields: ScreenField[]
  /** The settings as they were saved, for a screen that was. */
  saved?: ScreenSettings
  /** The saved connections, for the fields that take one. */
  connections?: SavedConnection[]
  /** The types of connections that are set in the environment. */
  envConnections?: string[]
  /** The types of connections that can be added. */
  connectionTypes?: string[]
}>()
const emit = defineEmits<{ addConnection: [key: string, type: string] }>()
const settings = defineModel<ScreenSettings>({ required: true })
const isMoved = computed(() => Boolean(props.saved && movedAddress(props.fields, props.saved, settings.value)))
</script>

<template>
  <div class="space-y-4">
    <template v-for="field in fields" :key="field.key">
      <SecretField
        v-if="field.type === 'password'"
        v-model="settings[field.key]!"
        :label="field.label"
        :help="field.help"
        :placeholder="field.placeholder"
        :required="field.required"
        :is-saved="saved?.[field.key] === true"
        :is-refused="isMoved && saved?.[field.key] === true"
      />
      <ConnectionSelect
        v-else-if="field.type === 'connection'"
        v-model="settings[field.key]!"
        :label="field.label"
        :help="field.help"
        :required="field.required"
        :connections="(connections || []).filter(connection => connection.type === field.connection)"
        :has-env="envConnections?.includes(field.connection)"
        :can-add="connectionTypes?.includes(field.connection)"
        @add="emit('addConnection', field.key, field.connection)"
      />
      <UFormField v-else :label="field.label" :help="field.help" :required="field.required">
        <USwitch v-if="field.type === 'toggle'" v-model="settings[field.key] as boolean" />
        <USelect v-else-if="field.type === 'select'" v-model="settings[field.key] as string" :name="field.key" :items="field.options" :required="field.required" class="w-full" />
        <UInputNumber v-else-if="field.type === 'number'" v-model="settings[field.key] as number" :min="field.min" :max="field.max" :required="field.required" class="w-full" />
        <UTextarea v-else-if="field.type === 'textarea'" v-model="settings[field.key] as string" :required="field.required" :maxlength="maxTextLength(field.type)" :rows="5" class="w-full" />
        <UInput v-else v-model="settings[field.key] as string" :type="field.type === 'url' ? 'url' : 'text'" :placeholder="field.placeholder" :required="field.required" :maxlength="maxTextLength(field.type)" class="w-full" />
      </UFormField>
    </template>
    <p v-if="!fields.length" class="text-sm text-muted">This screen has no settings.</p>
  </div>
</template>
