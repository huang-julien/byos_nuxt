<script setup lang="ts">
const props = defineProps<{ title?: string, text?: string, align?: string }>()
const { view } = useTrmnlView()

const lines = (props.text || '').split('\n')
const longest = Math.max(...lines.map(line => line.length))
const size = longest <= 16 && lines.length <= 3 ? 'large' : longest <= 30 && lines.length <= 6 ? 'medium' : 'small'
</script>

<template>
  <div class="note" :class="[view, size, align === 'left' ? 'left' : 'center']">
    <div v-if="title" class="title">{{ title }}</div>
    <div class="text">
      <div v-for="(line, index) in lines" :key="index" class="line">{{ line || ' ' }}</div>
    </div>
  </div>
</template>

<style scoped>
.note {
  display: flex;
  flex-direction: column;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 40px 56px;
  background: #fff;
  color: #000;
}
.center {
  align-items: center;
  text-align: center;
}
.left {
  align-items: flex-start;
  text-align: left;
}
.title {
  display: flex;
  margin-bottom: 24px;
  padding-bottom: 10px;
  border-bottom: 3px solid #000;
  font-size: 30px;
  font-weight: 700;
}
.text {
  display: flex;
  flex-direction: column;
}
.center .text {
  align-items: center;
}
.line {
  min-height: 0.6em;
  font-size: 34px;
  line-height: 1.3;
}
.large .line {
  font-size: 68px;
  font-weight: 700;
}
.medium .line {
  font-size: 44px;
}
.half-vertical.note,
.half-horizontal.note,
.quadrant.note {
  padding: 20px 24px;
}
.half-vertical .title,
.half-horizontal .title,
.quadrant .title {
  margin-bottom: 12px;
  font-size: 22px;
  border-bottom-width: 2px;
}
.half-vertical .line,
.half-horizontal .line {
  font-size: 24px;
}
.half-vertical.large .line,
.half-horizontal.large .line {
  font-size: 44px;
}
.half-vertical.medium .line,
.half-horizontal.medium .line {
  font-size: 30px;
}
.quadrant .line {
  font-size: 18px;
}
.quadrant.large .line {
  font-size: 34px;
}
.quadrant.medium .line {
  font-size: 24px;
}
</style>
