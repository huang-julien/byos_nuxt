<script setup lang="ts">
defineProps<{ name?: string, url?: string, pending?: boolean, empty?: boolean, failed?: { title: string, message: string } }>()
const { title } = useAppConfig().byos
</script>

<template>
  <div v-if="failed" class="empty failed"><ScreenError v-bind="failed" /></div>
  <div v-else-if="empty" class="empty">Empty</div>
  <div v-else class="welcome">
    <div class="mark">{{ title }}</div>
    <div class="headline">{{ name || 'Your TRMNL' }} is {{ pending ? 'waiting' : 'connected' }}</div>
    <div class="hint">{{ pending ? 'Accept it in the dashboard to use it' : 'Add screens to its playlist in the dashboard' }}</div>
    <div v-if="url" class="url">{{ url }}</div>
  </div>
</template>

<style scoped>
.welcome {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  background: #fff;
  color: #000;
}
.mark {
  display: flex;
  padding: 6px 16px;
  border-radius: 8px;
  background: #000;
  color: #fff;
  font-size: 22px;
  font-weight: 700;
}
.headline {
  margin-top: 28px;
  font-size: 44px;
  font-weight: 700;
  text-align: center;
}
.hint {
  margin-top: 14px;
  font-size: 24px;
  color: #555;
}
.url {
  display: flex;
  margin-top: 28px;
  padding: 8px 20px;
  border: 3px solid #000;
  border-radius: 8px;
  font-size: 26px;
  font-weight: 700;
}
.empty {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  background: #fff;
  color: #777;
  font-size: 20px;
}
.empty.failed {
  color: #000;
}
</style>
