<script setup lang="ts">
import { batteryPercent } from '#shared/byos'
import type { DeviceStatus } from '#shared/byos'

// What a device said about itself on its last call, as badges
const props = withDefaults(defineProps<{
  /** MAC address of the device. */
  id: string
  /** Missing for a device that was paired and has not asked for a screen yet. */
  status?: DeviceStatus
  /** The time "seen" is counted from, in ms. */
  now?: number
}>(), { status: undefined, now: () => Date.now() })

const seen = computed(() => {
  if (!props.status) return ''
  const minutes = Math.max(0, Math.round((props.now - Date.parse(props.status.seen)) / 60000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} h ago`
  return `${Math.round(minutes / 1440)} days ago`
})
const battery = computed(() => (props.status?.battery ? batteryPercent(props.status.battery) : undefined))
</script>

<template>
  <div class="flex flex-wrap gap-1.5 text-xs">
    <UBadge icon="i-lucide-fingerprint" :label="id" />
    <template v-if="status">
      <UBadge icon="i-lucide-clock" :label="`Seen ${seen}`" />
      <UBadge
        v-if="battery !== undefined"
        :color="battery < 20 ? 'warning' : 'neutral'"
        :icon="battery < 20 ? 'i-lucide-battery-low' : 'i-lucide-battery-medium'"
        :label="`${battery}% (${status.battery!.toFixed(2)} V)`"
      />
      <UBadge v-if="status.rssi" icon="i-lucide-wifi" :label="`${status.rssi} dBm`" />
      <UBadge icon="i-lucide-scaling" :label="`${status.width}×${status.height}`" />
      <UBadge v-if="status.model" icon="i-lucide-cpu" :label="status.model" />
      <UBadge v-if="status.firmware" icon="i-lucide-binary" :label="`Firmware ${status.firmware}`" />
    </template>
    <UBadge v-else color="warning" label="Has not asked for a screen yet" />
  </div>
</template>
