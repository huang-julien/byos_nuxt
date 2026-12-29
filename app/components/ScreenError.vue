<script setup lang="ts">
defineProps<{ title: string, message: string }>()

const { view } = useTrmnlView()
</script>

<template>
  <div class="error" :class="{ compact: view !== 'full' }">
    <div class="headline">{{ title }}</div>
    <div class="message">{{ message }}</div>
  </div>
</template>

<style scoped>
.error {
  display: flex;
  flex-direction: column;
  flex: 1;
  align-items: center;
  justify-content: center;
}
.headline {
  font-size: 44px;
  font-weight: 700;
}
.message {
  margin-top: 12px;
  font-size: 20px;
  color: #555;
  text-align: center;
}
.compact .headline {
  font-size: 22px;
  text-align: center;
}
.compact .message {
  margin-top: 6px;
  font-size: 14px;
}
</style>
