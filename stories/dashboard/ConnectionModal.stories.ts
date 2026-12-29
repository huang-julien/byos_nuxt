import { h, ref } from 'vue'
import { expect, fn, screen, waitFor } from 'storybook/test'
import { defaultSettings } from '../../shared/byos'
import type { ConnectionType, SavedConnection } from '../../shared/byos'
import preview from '../../.storybook/preview'
import ConnectionModal from '../../app/components/ConnectionModal.vue'

const type: ConnectionType = {
  label: 'Umami',
  icon: 'i-lucide-chart-line',
  fields: [
    { key: 'url', label: 'Address', type: 'url', default: '', required: true },
    { key: 'password', label: 'Password', type: 'password' },
  ],
}
const saved: SavedConnection = { id: 'home', type: 'umami', name: 'Home', revision: 1, settings: { url: 'http://umami.lan:3000', password: true } }
const created: SavedConnection = { ...saved, name: 'Umami', settings: defaultSettings(type.fields) }

const meta = preview.meta({
  title: 'Dashboard/ConnectionModal',
  component: ConnectionModal,
  args: { type, saved, onSave: fn(), onReload: fn(), onOverwrite: fn() },
  // closed until its button is pressed: an open one would cover the docs page
  render: args => ({
    setup() {
      const connection = ref<SavedConnection>()
      const open = () => {
        const { settings, ...rest } = args.saved || created
        connection.value = { ...rest, settings: { ...settings } }
      }
      return () => [
        h('button', { type: 'button', class: 'rounded border border-default px-3 py-1.5', onClick: open }, 'Open'),
        h(ConnectionModal, { ...args, 'modelValue': connection.value, 'onUpdate:modelValue': (value?: SavedConnection) => connection.value = value }),
      ]
    },
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open' }))
    await screen.findByRole('dialog')
  },
})

export const New = meta.story({ args: { saved: undefined }, tags: ['!autodocs'] })
export const Edit = meta.story({ tags: ['!autodocs'] })
/** It cannot be saved before one of the versions is chosen. */
export const ChangedElsewhere = meta.story({
  args: { conflict: { stored: { ...saved, revision: 2 } } },
  tags: ['!autodocs'],
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open' }))
    await expect(await screen.findByRole('button', { name: 'Save' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }))
    await expect(args.onReload).toHaveBeenCalledOnce()
    await userEvent.click(screen.getByRole('button', { name: 'Overwrite' }))
    await expect(args.onOverwrite).toHaveBeenCalledOnce()
    // the form is sent by itself, once it was checked
    await waitFor(() => expect(args.onSave).toHaveBeenCalledOnce())
  },
})
/** It becomes a new one, which is only saved with its own button. */
export const DeletedElsewhere = meta.story({
  args: { conflict: {} },
  tags: ['!autodocs'],
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open' }))
    await expect(await screen.findByRole('button', { name: 'Save' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Add it again' }))
    await expect(args.onOverwrite).toHaveBeenCalledOnce()
    await expect(args.onSave).not.toHaveBeenCalled()
  },
})
/** Nothing can be changed or closed until the server has answered. */
export const Saving = meta.story({
  args: { loading: true },
  tags: ['!autodocs'],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open' }))
    await expect(await screen.findByRole('textbox', { name: /Name/ })).toBeDisabled()
    for (const name of ['Close', 'Cancel', 'Save']) await expect(screen.getByRole('button', { name })).toBeDisabled()
    await userEvent.keyboard('{Escape}')
    await expect(screen.getByRole('dialog')).toHaveAttribute('data-state', 'open')
  },
})
export const Closed = meta.story({ play: () => {} })
