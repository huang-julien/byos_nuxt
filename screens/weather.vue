<script setup lang="ts">
import { fetchWeather } from '../server/utils/sources/weather'

const props = defineProps<{ city?: string, units?: string }>()
const { view } = useTrmnlView()

const result = await fetchWeather(props.city || '', props.units || 'metric')
const degrees = (value: number) => `${Math.round(value)}°`
const speed = props.units === 'imperial' ? 'mph' : 'km/h'
const weekday = (date: string) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))

const days = computed(() => (result.ok ? result.data.days.slice(1, view === 'full' ? 5 : 4) : []))
</script>

<template>
  <ScreenFrame
    :title="result.ok ? result.data.place : 'Weather'"
    :badge="result.ok ? result.data.current.summary : undefined"
    :as-of="result.ok ? result.asOf : undefined"
  >
    <ScreenError v-if="!result.ok" title="No weather" :message="result.error" />
    <div v-else class="weather" :class="view">
      <div class="now">
        <div class="temperature">{{ degrees(result.data.current.temperature) }}</div>
        <div class="facts">
          <div class="fact">Feels like {{ degrees(result.data.current.feelsLike) }}</div>
          <div class="fact">Wind {{ Math.round(result.data.current.wind) }} {{ speed }}</div>
          <div class="fact">Humidity {{ Math.round(result.data.current.humidity) }}%</div>
          <div v-if="result.data.days[0]" class="fact">
            Today {{ degrees(result.data.days[0].min) }} / {{ degrees(result.data.days[0].max) }}
          </div>
        </div>
      </div>
      <div v-if="view !== 'quadrant'" class="days">
        <div v-for="day in days" :key="day.date" class="day">
          <div class="name">{{ weekday(day.date) }}</div>
          <div class="range">{{ degrees(day.max) }} <span class="min">{{ degrees(day.min) }}</span></div>
          <div class="summary">{{ day.summary }}</div>
          <div v-if="day.rain !== null" class="rain">Rain {{ day.rain }}%</div>
        </div>
      </div>
    </div>
  </ScreenFrame>
</template>

<style scoped>
.weather {
  display: flex;
  flex-direction: column;
  flex: 1;
  justify-content: space-between;
}
.now {
  display: flex;
  align-items: center;
  flex: 1;
}
.temperature {
  font-size: 150px;
  font-weight: 700;
  line-height: 1;
}
.facts {
  display: flex;
  flex-direction: column;
  margin-left: 40px;
}
.fact {
  font-size: 24px;
  line-height: 1.45;
}
.days {
  display: flex;
  gap: 12px;
}
.day {
  display: flex;
  flex-direction: column;
  flex: 1;
  padding: 10px 14px;
  border: 2px solid #000;
  border-radius: 10px;
}
.name {
  font-size: 20px;
  font-weight: 700;
}
.range {
  display: flex;
  margin-top: 2px;
  font-size: 28px;
  font-weight: 700;
}
.min {
  margin-left: 8px;
  color: #666;
  font-weight: 400;
}
.summary,
.rain {
  font-size: 16px;
  color: #444;
  white-space: nowrap;
}
.half-vertical .now {
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
}
.half-vertical .facts {
  margin: 10px 0 0;
}
.half-vertical .temperature,
.half-horizontal .temperature {
  font-size: 96px;
}
.half-vertical .fact,
.half-horizontal .fact,
.quadrant .fact {
  font-size: 16px;
}
.half-vertical .days {
  gap: 6px;
}
.half-vertical .day {
  padding: 6px 8px;
}
.half-vertical .range {
  font-size: 18px;
}
.half-vertical .summary,
.half-vertical .rain {
  display: none;
}
.half-horizontal {
  flex-direction: row;
  align-items: center;
}
.half-horizontal .days {
  flex: 1.2;
  margin-left: 16px;
  gap: 8px;
}
.half-horizontal .day {
  padding: 6px 10px;
}
.half-horizontal .range {
  font-size: 20px;
}
.half-horizontal .summary,
.half-horizontal .rain {
  font-size: 13px;
}
.half-horizontal .facts,
.quadrant .facts {
  margin-left: 20px;
}
.quadrant .temperature {
  font-size: 80px;
}
</style>
