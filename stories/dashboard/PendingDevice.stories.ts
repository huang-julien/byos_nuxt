import { expect, fn } from 'storybook/test'
import preview from '../../.storybook/preview'
import PendingDevice from '../../app/components/PendingDevice.vue'

const meta = preview.meta({
  title: 'Dashboard/PendingDevice',
  component: PendingDevice,
  args: { id: 'AA:BB:CC:DD:EE:01', friendlyId: 'CBA595', onAccept: fn(), onRefuse: fn() },
})

export const Waiting = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Accept CBA595' }))
    await expect(args.onAccept).toHaveBeenCalledOnce()
  },
})
/** It registered, and has not asked for a screen yet. */
export const NoFriendlyId = meta.story({ args: { friendlyId: undefined } })
export const Saving = meta.story({ args: { disabled: true } })
