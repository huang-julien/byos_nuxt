import { h, ref } from 'vue'
import { expect, fn, screen } from 'storybook/test'
import preview from '../../.storybook/preview'
import ConfirmModal from '../../app/components/ConfirmModal.vue'

const meta = preview.meta({
  title: 'Dashboard/ConfirmModal',
  component: ConfirmModal,
  args: {
    title: 'Delete Paris?',
    description: 'It is also removed from playlists and mashups.',
    label: 'Delete',
    onConfirm: fn(),
    onClose: fn(),
  },
  // closed until its button is pressed: an open one would cover the docs page
  render: args => ({
    setup() {
      const title = ref<string>()
      const close = (then?: () => void) => {
        title.value = undefined
        then?.()
      }
      return () => [
        h('button', { type: 'button', class: 'rounded border border-default px-3 py-1.5', onClick: () => title.value = args.title }, 'Delete a screen'),
        h(ConfirmModal, { ...args, title: title.value, onConfirm: () => close(args.onConfirm), onClose: () => close(args.onClose) }),
      ]
    },
  }),
})

export const Closed = meta.story()

export const Open = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Delete a screen' }))
    await screen.findByRole('dialog', { name: 'Delete Paris?' })
  },
})

export const Confirmed = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Delete a screen' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await expect(args.onConfirm).toHaveBeenCalledOnce()
  },
})

/** The server has not answered yet: it cannot be asked twice. */
export const Loading = meta.story({
  args: { loading: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Delete a screen' }))
    await expect(await screen.findByRole('button', { name: 'Delete' })).toBeDisabled()
  },
})
