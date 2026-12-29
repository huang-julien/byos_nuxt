<script setup lang="ts">
import type { StoreNotice } from '#shared/byos'

// Says which files of the data folder were damaged, on every page
const props = defineProps<{
  notices: StoreNotice[]
  /** Something is being saved. */
  loading?: boolean
}>()
const emit = defineEmits<{ dismiss: [], startOver: [file: string] }>()

const restored = computed(() => props.notices.filter(notice => notice.restored))
const blocked = computed(() => props.notices.filter(notice => !notice.restored))

// closed once the file is not blocked any more
const asked = ref('')
const emptying = computed(() => blocked.value.find(notice => notice.file === asked.value)?.file)
</script>

<template>
  <div class="space-y-3">
    <UAlert
      v-for="{ file } in blocked"
      :key="file"
      role="alert"
      color="error"
      variant="subtle"
      icon="i-lucide-file-x"
      :title="`${file}.json is damaged`"
      description="No backup could be used, so what needs this file does not work. Restore it by hand (see the README), or start over without what it held."
      :actions="[{ label: 'Start over empty', color: 'error', variant: 'outline', disabled: loading, onClick: () => { asked = file } }]"
    />
    <UAlert
      v-if="restored.length"
      role="alert"
      color="warning"
      variant="subtle"
      icon="i-lucide-file-clock"
      title="A previous version was restored"
      :actions="[{ label: 'Dismiss', color: 'neutral', variant: 'outline', disabled: loading, onClick: () => emit('dismiss') }]"
    >
      <template #description>
        <p v-for="{ file } in restored" :key="file">
          {{ file }}.json was damaged; the previous version was restored. The damaged file was kept.
        </p>
        <p>The last change before that may be missing: check your devices.</p>
      </template>
    </UAlert>

    <ConfirmModal
      :title="emptying && `Start over with an empty ${emptying}.json?`"
      description="The dashboard loses everything this file held. The damaged file is kept in the data folder."
      label="Start over empty"
      :loading="loading"
      @confirm="emptying && emit('startOver', emptying)"
      @close="asked = ''"
    />
  </div>
</template>
