<script setup lang="ts">
import { provide } from 'vue'

type View = 'full' | 'half-horizontal' | 'half-vertical' | 'quadrant'

// Shows a part of a screen in the area a TRMNL gives it: the whole display, or a part of a mashup.
// It is the browser's rendering, not the e-ink image: nuxt-trmnl draws that one on the server.
const props = withDefaults(defineProps<{ view?: View }>(), { view: 'full' })

const size = {
  width: props.view === 'half-vertical' || props.view === 'quadrant' ? 400 : 800,
  height: props.view === 'half-horizontal' || props.view === 'quadrant' ? 240 : 480,
}
// what `useTrmnlView()` reads: <TrmnlScreen> provides it under this key
provide('nuxt-trmnl:view', { view: props.view, ...size })
</script>

<template>
  <div class="area" :style="{ width: `${size.width}px`, height: `${size.height}px` }">
    <slot />
  </div>
</template>

<style scoped>
.area {
  display: flex;
  outline: 1px solid #ccc;
  background: #fff;
  color: #000;
  font-family: sans-serif;
}
</style>
