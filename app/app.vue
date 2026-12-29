<script setup lang="ts">
// styles the dashboard only: Nuxt's `css` option would add it to every screen
import './assets/css/main.css'

useHead({
  title: useAppConfig().byos.title,
  htmlAttrs: { lang: 'en' },
  meta: [{ name: 'robots', content: 'noindex' }],
  link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
})
</script>

<template>
  <UApp>
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
