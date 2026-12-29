<script setup lang="ts">
const props = defineProps<{
  title: string
  badge?: string
  /** Outlines the badge instead of filling it. */
  badgeMuted?: boolean
  timeZone?: string
  asOf?: number
}>()

// 'full' on its own; a half or a quadrant inside <TrmnlScreen>, where everything gets tighter
const { view } = useTrmnlView()

const timeZone = props.timeZone || undefined
const clock = (date: Date) => date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone })
const weekday = (date: Date) => date.toLocaleDateString('en-GB', { weekday: 'short', timeZone })

const now = new Date()
const loaded = props.asOf === undefined ? undefined : new Date(props.asOf)
const time = loaded ? `as of ${weekday(loaded) === weekday(now) ? '' : `${weekday(loaded)} `}${clock(loaded)}` : clock(now)
</script>

<template>
  <div class="frame" :class="{ compact: view !== 'full' }">
    <div class="header">
      <div class="title">{{ title }}</div>
      <div v-if="badge" class="badge" :class="{ muted: badgeMuted }">{{ badge }}</div>
      <div class="spacer" />
      <div class="time">{{ time }}</div>
    </div>
    <div class="body">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.frame {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  padding: 20px 28px 24px;
  background: #fff;
  color: #000;
  font-size: 18px;
}
.header {
  display: flex;
  align-items: center;
  padding-bottom: 12px;
  border-bottom: 3px solid #000;
}
.title {
  font-size: 30px;
  font-weight: 700;
}
.badge {
  display: flex;
  margin-left: 16px;
  padding: 4px 12px;
  border-radius: 6px;
  background: #000;
  color: #fff;
  font-size: 16px;
  font-weight: 700;
  text-transform: uppercase;
}
.badge.muted {
  border: 2px solid #000;
  background: #fff;
  color: #000;
}
.spacer {
  display: flex;
  flex: 1;
}
.time {
  font-size: 20px;
  color: #555;
  white-space: nowrap;
}
.body {
  display: flex;
  flex-direction: column;
  flex: 1;
  padding-top: 16px;
}
.compact.frame {
  padding: 12px 16px 14px;
  font-size: 15px;
}
.compact .header {
  padding-bottom: 8px;
  border-bottom-width: 2px;
}
.compact .title {
  font-size: 22px;
  white-space: nowrap;
}
.compact .badge {
  margin-left: 10px;
  padding: 2px 8px;
  font-size: 12px;
  white-space: nowrap;
}
.compact .time {
  font-size: 15px;
}
.compact .body {
  padding-top: 10px;
}
</style>
