<script setup lang="ts">
import { ENV_CONNECTION } from '#byos'
import type { SavedConnection } from '#byos'
import type { ListedConnection } from '../components/ConnectionList.vue'

const { state, saving, saveConfig } = useByos()
const types = useConnectionTypes()
const { draft, original, conflict, type, create, edit, save, overwrite, reload } = useConnectionEditor()

const saved = computed(() => state.value!.config.connections || [])
const choices = Object.entries(types).map(([name, { label, icon }]) => ({ label, icon, onSelect: () => create(name) }))

const listed = computed((): ListedConnection[] => [
  ...state.value!.envConnections.flatMap((name) => {
    const form = types[name]
    if (!form) return []
    // a screen where nothing was chosen gets this one
    return { id: ENV_CONNECTION, name: form.label, type: form.label, icon: form.icon, screens: usedBy(name, '', ENV_CONNECTION), state: 'env' as const }
  }),
  ...saved.value.map(connection => ({
    id: connection.id,
    name: connection.name,
    type: types[connection.type]?.label || connection.type,
    icon: types[connection.type]?.icon || 'i-lucide-unplug',
    screens: usedBy(connection.type, connection.id),
    state: connection.unavailable && 'unavailable' as const,
  })),
])

const removing = ref<SavedConnection>()
async function remove() {
  const id = removing.value?.id
  if (id && await saveConfig(config => config.connections = config.connections?.filter(connection => connection.id !== id))) removing.value = undefined
}

// the server does not send their settings
const hasMissing = computed(() => state.value!.config.screens.some(screen => screen.unavailable))

const find = (id: string) => saved.value.find(connection => connection.id === id)
function startEdit(id: string) {
  const connection = find(id)
  if (connection) edit(connection)
}

function usedBy(connectionType: string, ...ids: string[]) {
  const { config, types: screenTypes } = state.value!
  return config.screens.filter(screen => screenTypes[screen.type]?.fields.some(field =>
    field.type === 'connection' && field.connection === connectionType && ids.includes(String(screen.settings[field.key] ?? '')),
  )).map(screen => screen.name)
}
</script>

<template>
  <section class="space-y-6">
    <PageHeader title="Connections" description="Servers and accounts that several screens can share.">
      <UButton v-if="choices.length === 1" label="Add connection" icon="i-lucide-plus" @click="choices[0]!.onSelect()" />
      <UDropdownMenu v-else-if="choices.length" :items="choices" :modal="false" :content="{ align: 'end' }">
        <UButton label="Add connection" icon="i-lucide-plus" trailing-icon="i-lucide-chevron-down" />
      </UDropdownMenu>
    </PageHeader>

    <ConnectionList v-if="listed.length" :connections="listed" :disabled="saving" @edit="startEdit" @remove="removing = find($event)" />
    <EmptyState v-else-if="choices.length" icon="i-lucide-plug" title="No connection yet">
      Add one, then choose it in the settings of a screen.
    </EmptyState>
    <EmptyState v-else icon="i-lucide-plug" title="No connection to set up">
      No screen of this app uses one.
    </EmptyState>

    <ConnectionModal
      v-model="draft"
      :type="type"
      :saved="original"
      :conflict="conflict"
      :loading="saving"
      @save="save"
      @reload="reload"
      @overwrite="overwrite"
    />
    <ConfirmModal
      :title="removing && `Delete ${removing.name}?`"
      :description="`Its settings and passwords are removed from this server.${hasMissing ? ' Screens that are not in this build are not counted: one of them may use it.' : ''}`"
      label="Delete"
      :loading="saving"
      @confirm="remove"
      @close="removing = undefined"
    />
  </section>
</template>
