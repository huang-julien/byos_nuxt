import { h, ref } from 'vue'
import { expect, fn, screen } from 'storybook/test'
import type { SavedConnection, SettingValue } from '../../shared/byos'
import preview from '../../.storybook/preview'
import ConnectionSelect from '../../app/components/ConnectionSelect.vue'

const connection = (id: string, name: string): SavedConnection => ({ id, name, type: 'umami', revision: 1, settings: {} })
const several = [connection('home', 'Home'), connection('work', 'Work')]

const meta = preview.meta({
  title: 'Dashboard/ConnectionSelect',
  component: ConnectionSelect,
  args: { label: 'Umami', modelValue: '', connections: several, canAdd: true, onAdd: fn() },
  // the story keeps the value, and shows what the server would be sent
  render: args => ({
    setup() {
      const value = ref<SettingValue>(args.modelValue)
      return () => h('form', { style: 'max-width: 24rem' }, [
        h(ConnectionSelect, { ...args, 'modelValue': value.value, 'onUpdate:modelValue': (next: SettingValue) => value.value = next }),
        h('pre', { class: 'mt-6 rounded bg-elevated p-3 text-xs' }, JSON.stringify(value.value)),
      ])
    },
  }),
})

/** None is saved yet, and none is set in the environment. */
export const None = meta.story({
  args: { connections: [] },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add a connection for Umami' }))
    await expect(args.onAdd).toHaveBeenCalledOnce()
  },
})
/** Without a choice, the screen gets the one of the environment. */
export const SetByTheEnvironment = meta.story({ args: { hasEnv: true } })
export const Several = meta.story({ args: { modelValue: 'work' } })
/** The form cannot be sent until one is chosen. */
export const Required = meta.story({
  args: { required: true },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const form = canvasElement.querySelector('form')!
    await expect(form.checkValidity()).toBe(false)
    await userEvent.click(canvas.getByRole('combobox', { name: /Umami/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'Work' }))
    await expect(form.checkValidity()).toBe(true)
  },
})
/** Its type has no form in this app. */
export const CannotAdd = meta.story({
  args: { canAdd: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: /^Add/ })).toBeNull()
  },
})
/** The one it had is not saved any more: the screen gets none until another is chosen. */
export const Removed = meta.story({ args: { modelValue: 'gone' } })
