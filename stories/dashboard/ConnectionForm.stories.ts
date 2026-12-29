import { h, ref } from 'vue'
import { expect, fn } from 'storybook/test'
import { defaultSettings } from '../../shared/byos'
import type { SavedConnection, ScreenField } from '../../shared/byos'
import preview from '../../.storybook/preview'
import ConnectionForm from '../../app/components/ConnectionForm.vue'

const fields: ScreenField[] = [
  { key: 'url', label: 'Address', type: 'url', default: '', placeholder: 'http://umami.lan:3000', required: true },
  { key: 'username', label: 'User', type: 'text', default: '' },
  { key: 'password', label: 'Password', type: 'password', required: true },
]
const saved = { url: 'http://umami.lan:3000', username: 'admin', password: true }
const connection: SavedConnection = { id: 'home', type: 'umami', name: 'Home', revision: 1, settings: saved }

const meta = preview.meta({
  title: 'Dashboard/ConnectionForm',
  component: ConnectionForm,
  args: { fields, saved, modelValue: connection, onSave: fn() },
  // the form changes the connection it is given: each story has its own copy
  render: args => ({
    setup() {
      const edited = ref<SavedConnection>({ ...args.modelValue, settings: { ...args.modelValue.settings } })
      return () => h('div', { style: 'max-width: 24rem' }, [
        h(ConnectionForm, { ...args, 'id': 'story-form', 'modelValue': edited.value, 'onUpdate:modelValue': (value: SavedConnection) => edited.value = value }),
        h('button', { type: 'submit', form: 'story-form', class: 'mt-6 rounded border border-default px-3 py-1.5' }, 'Save'),
      ])
    },
  }),
})

export const New = meta.story({
  args: { saved: undefined, modelValue: { ...connection, name: 'Umami', settings: defaultSettings(fields) } },
})
/** The saved password is not sent to the browser: it is only said to be there. */
export const SavedPassword = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }))
    await expect(args.onSave).toHaveBeenCalledOnce()
  },
})
/** The address is on another server now: the saved password must not be sent there. */
export const PasswordAgain = meta.story({
  args: { modelValue: { ...connection, settings: { ...saved, url: 'http://other.lan:3000' } } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }))
    await expect(args.onSave).not.toHaveBeenCalled()
  },
})
