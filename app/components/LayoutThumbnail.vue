<script setup lang="ts">
import { mashupLayout } from '#shared/byos'
import type { MashupLayoutName } from '#shared/byos'

// A small drawing of a mashup layout
const props = defineProps<{ layout: MashupLayoutName }>()
const layout = computed(() => mashupLayout(props.layout))
</script>

<template>
  <span class="flex aspect-[5/3] w-full gap-0.5" :class="layout.direction === 'row' ? 'flex-row' : 'flex-col'">
    <span
      v-for="(group, g) in layout.groups"
      :key="g"
      class="flex flex-1 gap-0.5"
      :class="layout.direction === 'row' ? 'flex-col' : 'flex-row'"
    >
      <span v-for="(_, s) in group" :key="s" class="flex-1 rounded-xs bg-current opacity-60" />
    </span>
  </span>
</template>
