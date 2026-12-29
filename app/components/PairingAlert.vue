<script setup lang="ts">
// Shown while a new device can be let in: how to point a TRMNL at this server
defineProps<{
  /** Time left, such as `14:32`. */
  left: string
  /** Address of this server, as the device has to reach it. */
  origin: string
}>()
</script>

<template>
  <UAlert color="primary" variant="subtle" icon="i-lucide-radio" :title="`Pairing is open for ${left}`">
    <template #description>
      <ol class="mt-2 list-decimal space-y-1.5 pl-5">
        <li>Hold the button on the back of your TRMNL until it shows its Wi-Fi setup screen.</li>
        <li>Join the <b>TRMNL</b> Wi-Fi network with your phone and choose your home network.</li>
        <li>
          Under "Custom server", enter <code class="inline-block max-w-full rounded-md bg-default px-1.5 font-semibold wrap-anywhere text-highlighted ring ring-default">{{ origin }}</code>
          (no slash at the end).
        </li>
      </ol>
      <p class="mt-3">
        A new device appears below once it connects. It says that it is waiting, and shows nothing else until you accept it.
        Pairing stays open until you accept a device, or until the time is up.
        A device that was reset and is still listed has to be removed first.
      </p>
    </template>
  </UAlert>
</template>
