<script setup lang="ts">
import { maxTextLength } from '#shared/byos'
import type { ScreenField, ScreenSettings } from '#shared/byos'

// The form of a screen, built from the fields `shared/screens.ts` gives it
defineProps<{ fields: ScreenField[] }>()
const settings = defineModel<ScreenSettings>({ required: true })
</script>

<template>
  <div class="space-y-4">
    <UFormField v-for="field in fields" :key="field.key" :label="field.label" :help="field.help" :required="field.required">
      <USwitch v-if="field.type === 'toggle'" v-model="settings[field.key] as boolean" />
      <USelect v-else-if="field.type === 'select'" v-model="settings[field.key] as string" :items="field.options" class="w-full" />
      <UInputNumber v-else-if="field.type === 'number'" v-model="settings[field.key] as number" :min="field.min" :max="field.max" class="w-full" />
      <UTextarea v-else-if="field.type === 'textarea'" v-model="settings[field.key] as string" :required="field.required" :maxlength="maxTextLength(field.type)" :rows="5" class="w-full" />
      <UInput v-else v-model="settings[field.key] as string" :type="field.type === 'url' ? 'url' : 'text'" :placeholder="field.placeholder" :required="field.required" :maxlength="maxTextLength(field.type)" class="w-full" />
    </UFormField>
    <p v-if="!fields.length" class="text-sm text-muted">This screen has no settings.</p>
  </div>
</template>
