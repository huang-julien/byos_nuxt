<script setup lang="ts">
import { maxTextLength } from '#byos'
import type { SettingValue } from '#byos'

// A password the server never sends back: the value is `true` for the saved one, `false` for none, or a new one
const props = defineProps<{
  label: string
  help?: string
  placeholder?: string
  required?: boolean
  /** Whether one is saved. */
  isSaved?: boolean
  /** The saved one cannot be used any more: it has to be entered again. */
  isRefused?: boolean
}>()
const value = defineModel<SettingValue>({ required: true })

const replacing = ref(false)
const isKept = computed(() => value.value === true && props.isSaved && !props.isRefused)
const isCleared = ref(false)
watch(value, (value) => {
  if (typeof value === 'boolean') isCleared.value = !value
}, { immediate: true })

const typed = computed({
  get: () => (typeof value.value === 'string' ? value.value : ''),
  // left empty, the field changes nothing
  set: text => value.value = text || Boolean(props.isSaved && !isCleared.value),
})

const note = computed(() => {
  if (!props.isSaved) return props.help
  if (props.isRefused) return 'Enter it again: the address is on another server now.'
  return isCleared.value ? 'The saved one is removed when you save.' : 'Left empty, the saved one is kept.'
})

// the button that was pressed goes away: the focus would be lost with it
const input = useTemplateRef('input')
const replaceButton = useTemplateRef('replaceButton')
async function focusInput() {
  await nextTick()
  input.value?.inputRef?.focus()
}
function replace() {
  replacing.value = true
  return focusInput()
}
function clear() {
  value.value = false
  replacing.value = false
  return focusInput()
}
async function keep() {
  value.value = true
  replacing.value = false
  await nextTick()
  replaceButton.value?.$el.focus()
}
</script>

<template>
  <UFormField :label="label" :help="isKept && !replacing ? help : note" :required="required">
    <div v-if="isKept && !replacing" class="flex items-center gap-2">
      <UInput model-value="Saved" readonly icon="i-lucide-lock" variant="soft" class="w-full" />
      <UButton ref="replaceButton" label="Replace" :aria-label="`Replace ${label}`" color="neutral" variant="outline" size="sm" @click="replace" />
      <UButton label="Clear" :aria-label="`Clear ${label}`" color="neutral" variant="ghost" size="sm" @click="clear" />
    </div>
    <div v-else class="flex items-center gap-2">
      <UInput ref="input" v-model="typed" type="password" autocomplete="new-password" :placeholder="placeholder" :required="isRefused ? required || value === true : required && !isKept" :maxlength="maxTextLength('password')" class="w-full" />
      <UButton v-if="isRefused && value === true && !required" label="Clear" :aria-label="`Clear ${label}`" color="neutral" variant="ghost" size="sm" @click="clear" />
      <UButton v-else-if="isSaved && !isRefused" label="Keep" :aria-label="`Keep the saved ${label}`" color="neutral" variant="ghost" size="sm" @click="keep" />
    </div>
  </UFormField>
</template>
