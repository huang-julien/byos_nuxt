<script setup lang="ts">
import { ENV_CONNECTION } from '#byos'
import type { SavedConnection, SettingValue } from '#byos'

// Chooses the connection of a screen. The value is its id, or empty: the one of the environment when there is one
const props = defineProps<{
  label: string
  help?: string
  required?: boolean
  /** Those of the type it takes. */
  connections: SavedConnection[]
  /** Whether one of this type is set in the environment. */
  hasEnv?: boolean
  /** Whether one can be added: its type has a form. */
  canAdd?: boolean
}>()
const value = defineModel<SettingValue>({ required: true })
const emit = defineEmits<{ add: [] }>()

// an empty string cannot be a choice: a select has no item for it
const EMPTY = '-'
const name = useId()

const items = computed(() => {
  const saved = props.connections.map(({ id, name, unavailable }) => ({ label: unavailable ? `${name} (unavailable)` : name, value: id, disabled: unavailable }))
  const isGone = chosen.value && !saved.some(item => item.value === chosen.value)
  return [
    // without one of the environment, a required field has to be chosen
    ...(props.required && !props.hasEnv ? [] : [{ label: props.hasEnv ? 'Set by the environment' : 'None', value: EMPTY }]),
    ...saved,
    ...(isGone ? [{ label: 'Removed connection', value: chosen.value, disabled: true }] : []),
  ]
})
const chosen = computed(() => (value.value === ENV_CONNECTION ? '' : String(value.value || '')))
const selected = computed({
  get: () => chosen.value || (props.required && !props.hasEnv ? undefined : EMPTY),
  set: id => value.value = id === EMPTY ? '' : String(id),
})
</script>

<template>
  <UFormField :label="label" :help="help" :required="required">
    <div class="flex items-center gap-2">
      <!-- without a name, the browser does not check that it is filled in -->
      <USelect v-model="selected" :name="name" :items="items" :required="required" placeholder="Choose a connection" class="min-w-0 flex-1" />
      <UButton v-if="canAdd" label="Add" icon="i-lucide-plus" :aria-label="`Add a connection for ${label}`" color="neutral" variant="outline" @click="emit('add')" />
    </div>
  </UFormField>
</template>
