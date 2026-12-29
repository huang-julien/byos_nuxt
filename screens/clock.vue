<script setup lang="ts">
const props = defineProps<{ timeZone?: string, hour12?: boolean, locale?: string }>()
const { view } = useTrmnlView()

const isValid = (locale: string, timeZone?: string) => {
  try {
    return Boolean(new Intl.DateTimeFormat(locale, { timeZone }))
  }
  catch {
    return false
  }
}
const locale = props.locale && isValid(props.locale) ? props.locale : 'en-GB'
const timeZone = props.timeZone || undefined
const known = isValid(locale, timeZone)

const now = new Date()
const format = (options: Intl.DateTimeFormatOptions) => known ? new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(now) : ''

const time = format({ hour: props.hour12 ? 'numeric' : '2-digit', minute: '2-digit', hour12: Boolean(props.hour12) })
const weekday = format({ weekday: 'long' })
const date = format({ day: 'numeric', month: 'long', year: 'numeric' })
</script>

<template>
  <div class="clock" :class="view">
    <ScreenError v-if="!known" title="No time" :message="`Unknown time zone: ${timeZone}`" />
    <template v-else>
      <div class="weekday">{{ weekday }}</div>
      <div class="time">{{ time }}</div>
      <div class="date">{{ date }}</div>
    </template>
  </div>
</template>

<style scoped>
.clock {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  background: #fff;
  color: #000;
}
.weekday {
  font-size: 40px;
  font-weight: 700;
  text-transform: capitalize;
}
.time {
  font-size: 200px;
  font-weight: 700;
  line-height: 1.05;
  white-space: nowrap;
}
.date {
  font-size: 34px;
  color: #444;
}
.half-vertical .time,
.half-horizontal .time {
  font-size: 120px;
}
.half-vertical .weekday,
.half-horizontal .weekday {
  font-size: 30px;
}
.half-vertical .date,
.half-horizontal .date {
  font-size: 24px;
}
.quadrant .time {
  font-size: 96px;
}
.quadrant .weekday {
  font-size: 24px;
}
.quadrant .date {
  font-size: 20px;
}
</style>
