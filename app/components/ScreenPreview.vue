<script setup lang="ts">
// The image a device would get, at the proportions of the display
const props = defineProps<{
  src?: string
  alt: string
  /** There is no image because the screen failed to render. */
  failed?: boolean
  /** Says why there can be no image, in its place. */
  note?: string
}>()

const broken = ref(false)
const loading = ref(true)
const shown = computed(() => props.src && !broken.value && !props.failed && !props.note)
watch(() => props.src, () => {
  broken.value = false
  loading.value = true
})
</script>

<template>
  <!-- e-ink is white in dark mode too -->
  <span class="relative block aspect-[5/3] w-full overflow-hidden rounded-md ring ring-default" :class="shown ? 'bg-white' : 'bg-elevated'">
    <img
      v-if="shown"
      :src="src"
      :alt="alt"
      class="size-full object-contain"
      :class="{ 'opacity-40': loading }"
      loading="lazy"
      @load="loading = false"
      @error="broken = true"
    >
    <span v-else class="grid size-full place-items-center p-2 text-center text-xs text-muted">
      {{ note || (src || failed ? 'No preview: the screen failed to render' : 'Nothing to show yet') }}
    </span>
  </span>
</template>
