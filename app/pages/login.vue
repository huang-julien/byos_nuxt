<script setup lang="ts">
definePageMeta({ layout: false })

const { title } = useAppConfig().byos

const password = ref('')
const error = ref('')
const loading = ref(false)
// what was typed or filled in before the page is interactive: hydration empties the input, so it is read before
const typed = import.meta.client ? document.querySelector<HTMLInputElement>('input[name=password]')?.value : ''

// until the page is interactive, the browser would submit the form itself
const ready = ref(false)
onMounted(() => {
  password.value ||= typed || ''
  ready.value = true
})

async function login() {
  loading.value = true
  error.value = ''
  try {
    await $fetch('/api/login', { method: 'POST', body: { password: password.value } })
    await navigateTo('/', { replace: true })
  }
  catch (reason) {
    error.value = (reason as { data?: { message?: string } }).data?.message || 'The server did not answer. Check its log.'
    loading.value = false
  }
}
</script>

<template>
  <main class="grid min-h-svh place-items-center p-4">
    <UColorModeButton class="fixed top-4 right-4" />
    <UCard class="w-full max-w-sm">
      <form method="post" class="space-y-6" @submit.prevent="login">
        <div class="space-y-3 text-center">
          <AppMark class="mx-auto size-12 rounded-xl" />
          <div>
            <h1 class="text-2xl text-highlighted">{{ title }}</h1>
            <p class="mt-1 text-sm text-muted">Log in to manage your TRMNL devices.</p>
          </div>
        </div>

        <!-- lets password managers save the password under a name -->
        <input type="text" name="username" autocomplete="username" value="admin" hidden>
        <UFormField label="Password" name="password" :error="error || undefined">
          <UInput
            v-model="password"
            type="password"
            name="password"
            autocomplete="current-password"
            icon="i-lucide-lock"
            size="lg"
            required
            autofocus
            class="w-full"
          />
        </UFormField>
        <UButton type="submit" label="Log in" size="lg" block :loading="loading" :disabled="!ready" />
      </form>
    </UCard>
  </main>
</template>
