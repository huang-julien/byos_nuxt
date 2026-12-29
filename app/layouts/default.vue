<script setup lang="ts">
const { state, loadError, saving, refresh, dismissNotices, startOver } = useByos()
const route = useRoute()

// what the server sends in place of a blocked file is empty: no page shows it, or saves over it
const blocked = computed(() => state.value?.notices.some(({ file, restored }) =>
  !restored && (file === 'config' || (file === 'devices' && route.path === '/'))))

let poll: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  refresh()
  // a file that is restored by hand shows up without a reload
  poll = setInterval(() => {
    if (blocked.value && document.visibilityState === 'visible') refresh()
  }, 10000)
})
onUnmounted(() => clearInterval(poll))

const { clear } = useUserSession()
const toast = useToast()

const links = [
  { label: 'Devices', to: '/', icon: 'i-lucide-monitor-smartphone' },
  { label: 'Playlists', to: '/playlists', icon: 'i-lucide-list-video' },
  { label: 'Screens', to: '/screens', icon: 'i-lucide-gallery-thumbnails' },
  { label: 'Mashups', to: '/mashups', icon: 'i-lucide-layout-grid' },
]

async function logout() {
  try {
    await clear()
  }
  catch {
    toast.add({ title: 'Not logged out', description: 'The server did not answer. Try again.', color: 'error' })
    return
  }
  await navigateTo('/login', { external: true })
}
</script>

<template>
  <div>
    <UHeader title="byos-nuxt" :ui="{ title: 'items-center gap-2.5 font-heading text-lg font-medium' }">
      <template #title>
        <AppMark />
        byos-nuxt
      </template>

      <UNavigationMenu :items="links" variant="link" color="neutral" highlight highlight-color="primary" aria-label="Sections" :ui="{ link: 'after:-bottom-4', linkLeadingIcon: 'hidden' }" />

      <template #body>
        <UNavigationMenu :items="links" orientation="vertical" color="neutral" aria-label="Sections" :ui="{ link: 'py-2.5 text-base' }" />
      </template>

      <template #right>
        <UColorModeButton />
        <UButton label="Log out" aria-label="Log out" icon="i-lucide-log-out" color="neutral" variant="ghost" :ui="{ label: 'hidden sm:inline' }" @click="logout" />
      </template>
    </UHeader>

    <UMain>
      <UContainer class="space-y-6 py-8 sm:py-12">
        <UAlert
          v-if="loadError"
          role="alert"
          color="warning"
          variant="subtle"
          icon="i-lucide-cloud-off"
          :title="state ? 'This page is not up to date' : 'The dashboard could not be loaded'"
          :description="loadError"
          :actions="[{ label: 'Retry', color: 'neutral', variant: 'outline', loadingAuto: true, onClick: () => refresh() }]"
        />
        <DataNotices v-if="state?.notices.length" :notices="state.notices" :loading="saving" @dismiss="dismissNotices" @start-over="startOver" />
        <slot v-if="state && !blocked" />
        <div v-else-if="!state && !loadError" class="grid place-items-center py-24 text-muted">
          <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin" />
        </div>
      </UContainer>
    </UMain>
  </div>
</template>
