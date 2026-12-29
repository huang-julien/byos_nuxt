import { h, ref } from 'vue'
import { expect } from 'storybook/test'
import type { SettingValue } from '../../shared/byos'
import preview from '../../.storybook/preview'
import SecretField from '../../app/components/SecretField.vue'

const meta = preview.meta({
  title: 'Dashboard/SecretField',
  component: SecretField,
  args: { label: 'Password', modelValue: false },
  // the story keeps the value, and shows what the server would be sent
  render: args => ({
    setup() {
      const value = ref<SettingValue>(args.modelValue)
      return () => h('div', { style: 'max-width: 24rem' }, [
        h(SecretField, { ...args, 'modelValue': value.value, 'onUpdate:modelValue': (next: SettingValue) => value.value = next }),
        h('pre', { class: 'mt-6 rounded bg-elevated p-3 text-xs' }, JSON.stringify(value.value)),
      ])
    },
  }),
})

export const NotSet = meta.story()
/** The focus follows: from Replace and Clear to the field, and back with Keep. */
export const Saved = meta.story({
  args: { modelValue: true, isSaved: true },
  play: async ({ canvas, userEvent }) => {
    for (const name of ['Replace Password', 'Clear Password']) {
      await userEvent.click(canvas.getByRole('button', { name }))
      await expect(canvas.getByLabelText('Password')).toHaveFocus()
      await userEvent.click(canvas.getByRole('button', { name: 'Keep the saved Password' }))
      await expect(canvas.getByRole('button', { name: 'Replace Password' })).toHaveFocus()
    }
  },
})
/** The address it was saved for is on another server now. */
export const Refused = meta.story({ args: { modelValue: true, isSaved: true, isRefused: true } })
/** It cannot be left out either. */
export const RefusedAndRequired = meta.story({
  args: { modelValue: true, isSaved: true, isRefused: true, required: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText(/^Password/)).toBeRequired()
    await expect(canvas.queryByRole('button')).toBeNull()
  },
})
