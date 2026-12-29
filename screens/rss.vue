<script setup lang="ts">
import { fetchFeed } from '../server/utils/sources/feed'

const props = defineProps<{ title?: string, url?: string, count?: number }>()
const { view } = useTrmnlView()

const result = await fetchFeed(props.url || '', useRuntimeConfig().allowPrivateUrls === true)
const room = { 'full': 12, 'half-vertical': 7, 'half-horizontal': 4, 'quadrant': 3 }[view]
const items = computed(() => (result.ok ? result.data.items.slice(0, Math.min(props.count || 7, room)) : []))

function age(date: number | null) {
  if (!date) return ''
  const minutes = Math.max(0, Math.round((Date.now() - date) / 60000))
  if (minutes < 60) return `${minutes} min`
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} h`
  return `${Math.round(minutes / 1440)} d`
}
</script>

<template>
  <ScreenFrame :title="title || (result.ok && result.data.title) || 'News'" :as-of="result.ok ? result.asOf : undefined">
    <ScreenError v-if="!result.ok" title="No headlines" :message="result.error" />
    <ScreenError v-else-if="!items.length" title="No headlines" message="The feed is empty" />
    <div v-else class="items" :class="[view, { dense: items.length > 8 }]">
      <div v-for="(item, index) in items" :key="index" class="item">
        <div class="number">{{ index + 1 }}</div>
        <div class="headline">{{ item.title }}</div>
        <div v-if="item.date && view === 'full'" class="age">{{ age(item.date) }}</div>
      </div>
    </div>
  </ScreenFrame>
</template>

<style scoped>
.items {
  display: flex;
  flex-direction: column;
  flex: 1;
  justify-content: space-between;
}
.item {
  display: flex;
  align-items: center;
  flex: 1;
  border-bottom: 1px solid #999;
}
.item:last-child {
  border-bottom: none;
}
.number {
  display: flex;
  flex: none;
  width: 44px;
  font-size: 22px;
  font-weight: 700;
  color: #555;
}
.headline {
  flex: 1;
  overflow: hidden;
  font-size: 23px;
  line-height: 1.2;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.age {
  display: flex;
  flex: none;
  margin-left: 16px;
  font-size: 18px;
  color: #555;
}
.dense .headline {
  font-size: 19px;
}
.dense .number {
  font-size: 18px;
}
.half-vertical .headline,
.quadrant .headline {
  font-size: 16px;
  white-space: normal;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.half-horizontal .headline {
  font-size: 19px;
}
.half-vertical .number,
.half-horizontal .number,
.quadrant .number {
  width: 26px;
  font-size: 16px;
}
</style>
