<script setup lang="ts">
import { provide } from 'vue'

type View = 'full' | 'half-horizontal' | 'half-vertical' | 'quadrant'

const props = withDefaults(defineProps<{ view?: View }>(), { view: 'full' })

const size = {
  width: props.view === 'half-vertical' || props.view === 'quadrant' ? 400 : 800,
  height: props.view === 'half-horizontal' || props.view === 'quadrant' ? 240 : 480,
}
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
