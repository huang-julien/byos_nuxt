<script setup lang="ts">
import { MASHUP_LAYOUTS } from '#shared/byos'
import type { MashupLayoutName } from '#shared/byos'

// The seven mashup layouts of trmnl.com, to pick one
const layout = defineModel<MashupLayoutName>({ required: true })
const layouts = Object.entries(MASHUP_LAYOUTS) as Array<[MashupLayoutName, { label: string }]>
</script>

<template>
  <fieldset>
    <legend class="mb-1.5 text-sm font-medium text-default">Layout</legend>
    <div class="flex flex-wrap gap-2">
      <button
        v-for="[name, item] in layouts"
        :key="name"
        type="button"
        class="card-button w-16 p-1.5"
        :class="name === layout ? 'bg-primary/10 text-primary ring-2 ring-primary' : 'text-dimmed'"
        :title="item.label"
        :aria-label="item.label"
        :aria-pressed="name === layout"
        @click="layout = name"
      >
        <LayoutThumbnail :layout="name" />
      </button>
    </div>
  </fieldset>
</template>
