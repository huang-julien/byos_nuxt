import { defaultSettings, dropLostSecrets, maskSecrets, newId } from '#byos'
import type { ConnectionType, SavedConnection } from '#byos'

/** Adds and edits connections: `ConnectionModal` shows the `draft`, a copy that is saved as a whole. */
export function useConnectionEditor() {
  const { saveConfig } = useByos()
  const types = useConnectionTypes()

  const draft = ref<SavedConnection>()
  // what the editor started from: `undefined` when it was not saved yet
  const original = ref<SavedConnection>()
  // set when another tab changed the connection, or deleted it: then it has no `stored`
  const conflict = ref<{ stored?: SavedConnection }>()
  // the last save the server did not answer: what is stored can be it
  let unanswered: SavedConnection | undefined
  const type = computed(() => (draft.value ? types[draft.value.type] : undefined))

  function create(name: string) {
    const form = types[name]
    if (!form) return
    draft.value = { id: newId(), type: name, name: form.label, revision: 1, settings: defaultSettings(form.fields) }
    original.value = undefined
    conflict.value = undefined
    unanswered = undefined
  }
  function edit(connection: SavedConnection) {
    draft.value = structuredClone(toRaw(connection))
    original.value = structuredClone(toRaw(connection))
    conflict.value = undefined
    unanswered = undefined
  }

  /** Answers the id of the connection once it is saved. */
  async function save() {
    const edited = draft.value
    if (!edited) return
    const connection = structuredClone(toRaw(edited))
    const saved = await saveConfig((config) => {
      const connections = config.connections ||= []
      const index = connections.findIndex(item => item.id === connection.id)
      const stored = connections[index]
      if (stored?.revision !== original.value?.revision && !(stored && unanswered && isSame(stored, unanswered))) {
        if (draft.value === edited) conflict.value = { stored }
        return false
      }
      if (stored) connections[index] = connection
      else connections.push(connection)
    }, () => {
      if (draft.value === edited) unanswered = connection
    })
    if (!saved) return
    if (draft.value === edited) draft.value = undefined
    return connection.id
  }

  /** Makes the draft one for the latest version, or a new one after a deletion. The form is submitted again after it. */
  function overwrite() {
    original.value = conflict.value?.stored
    if (draft.value) dropLostSecrets(type.value?.fields || [], draft.value.settings, original.value?.settings)
    conflict.value = undefined
  }
  function reload() {
    if (conflict.value?.stored) edit(conflict.value.stored)
    else draft.value = undefined
  }

  function isSame(a: SavedConnection, b: SavedConnection) {
    // the server trims the name, and only says whether a password is set
    const text = ({ name, type, settings }: SavedConnection) => JSON.stringify([name.trim(), maskSecrets(types[type]?.fields || [], settings)])
    return text(a) === text(b)
  }

  return { draft, original, conflict, type, create, edit, save, overwrite, reload }
}

/** The connections of `app.config.ts`, by their type. */
export const useConnectionTypes = (): Record<string, ConnectionType> => useAppConfig().byos.connections || {}
