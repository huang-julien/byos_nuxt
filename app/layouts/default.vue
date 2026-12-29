<script setup lang="ts">
const { state, loadError, saving, refresh, dismissNotices, startOver, retryImport, skipImport, dismissImportWarnings } = useByos()
const route = useRoute()

// what the server sends in place of a blocked file, or while the import has failed, is empty: no page shows it, or saves over it
const blocked = computed(() => state.value?.import.state === 'failed' || state.value?.notices.some(({ file, restored }) =>
  !restored && (file === 'config' || (file === 'devices' && route.path === '/'))))

let poll: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  refresh()
  // a file that is restored by hand, or an import that takes long, shows up without a reload
  poll = setInterval(() => {
    if ((!state.value || blocked.value) && document.visibilityState === 'visible') refresh()
  }, 10000)
})
onUnmounted(() => clearInterval(poll))

const { clear } = useUserSession()
const toast = useToast()

const { title, nav = [] } = useAppConfig().byos
const connectionTypes = useConnectionTypes()
// those of a type that is gone can still be deleted
const hasConnections = computed(() => Boolean(Object.keys(connectionTypes).length || state.value?.config.connections?.length))
const links = computed(() => [
  { label: 'Devices', to: '/', icon: 'i-lucide-monitor-smartphone' },
  { label: 'Playlists', to: '/playlists', icon: 'i-lucide-list-video' },
  { label: 'Screens', to: '/screens', icon: 'i-lucide-gallery-thumbnails' },
  { label: 'Mashups', to: '/mashups', icon: 'i-lucide-layout-grid' },
  ...(hasConnections.value ? [{ label: 'Connections', to: '/connections', icon: 'i-lucide-plug' }] : []),
  ...nav,
])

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
    <UHeader :title="title" :ui="{ title: 'items-center gap-2.5 font-heading text-lg font-medium' }">
      <template #title>
        <AppMark />
        {{ title }}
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
        <ImportNotice
          v-if="state && (state.import.state === 'failed' || state.import.warnings.length)"
          :status="state.import"
          :loading="saving"
          @retry="retryImport"
          @skip="skipImport"
          @dismiss="dismissImportWarnings"
        />
        <DataNotices v-if="state?.notices.length" :notices="state.notices" :loading="saving" @dismiss="dismissNotices" @start-over="startOver" />
        <!-- the server has no state to render a page with: this also tells Nuxt so -->
        <ClientOnly>
          <slot v-if="state && !blocked" />
        </ClientOnly>
        <div v-if="!state && !loadError" class="grid place-items-center py-24 text-muted">
          <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin" />
        </div>
      </UContainer>
    </UMain>
  </div>
</template>
