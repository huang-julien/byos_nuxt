<script setup lang="ts">
/** A connection, as the list shows it. */
export interface ListedConnection {
  id: string
  name: string
  /** Label of its type. */
  type: string
  icon: string
  /** Names of the screens that use it. */
  screens: string[]
  /** `env`: set in the environment. `unavailable`: its type is not in this build. */
  state?: 'env' | 'unavailable'
}

// The connections of the Connections page, with where each is used
defineProps<{
  connections: ListedConnection[]
  /** Something is being saved. */
  disabled?: boolean
}>()
const emit = defineEmits<{ edit: [id: string], remove: [id: string] }>()

const usage = ({ screens, state }: ListedConnection) => {
  if (!screens.length) return 'Not used by a screen'
  const used = `Used by ${screens.join(', ')}`
  return state === 'env' ? used : `${used}. To delete it, choose another one there first.`
}
</script>

<template>
  <ul class="divide-y divide-default rounded-lg bg-default ring ring-default">
    <li v-for="connection in connections" :key="`${connection.type}:${connection.id}`" class="flex flex-wrap items-center gap-4 p-4">
      <span class="grid size-9 flex-none place-items-center rounded-lg bg-elevated text-muted">
        <UIcon :name="connection.icon" class="size-5" />
      </span>
      <div class="min-w-0 flex-1 basis-48 space-y-1">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 class="min-w-0 font-sans font-medium break-words text-highlighted">{{ connection.name }}</h2>
          <UBadge v-if="connection.state === 'env'" label="Set by the environment" icon="i-lucide-lock" />
          <UBadge v-else-if="connection.state === 'unavailable'" label="Unavailable" icon="i-lucide-unplug" color="warning" />
        </div>
        <p class="text-sm break-words text-muted">{{ connection.type }} · {{ usage(connection) }}</p>
        <p v-if="connection.state === 'env'" class="text-sm text-muted">Change it in the environment variables of the server.</p>
        <p v-else-if="connection.state === 'unavailable'" class="text-sm text-muted">
          This build does not know its type. Its settings are kept, and work again once the type is back.
        </p>
      </div>
      <div v-if="connection.state !== 'env'" class="ml-auto flex gap-2">
        <UButton v-if="!connection.state" label="Edit" :aria-label="`Edit ${connection.name}`" color="neutral" variant="outline" size="sm" @click="emit('edit', connection.id)" />
        <UButton
          label="Delete"
          icon="i-lucide-trash-2"
          :aria-label="`Delete ${connection.name}`"
          color="error"
          variant="ghost"
          size="sm"
          :disabled="disabled || connection.screens.length > 0"
          @click="emit('remove', connection.id)"
        />
      </div>
    </li>
  </ul>
</template>
