import { expect, fn, screen, within } from 'storybook/test'
import preview from '../../.storybook/preview'
import DataNotices from '../../app/components/DataNotices.vue'

const at = '2026-12-28T18:00:00Z'

const meta = preview.meta({
  title: 'Dashboard/DataNotices',
  component: DataNotices,
  args: { notices: [{ file: 'config', restored: true, at }], onDismiss: fn(), onStartOver: fn() },
})

export const Restored = meta.story()
/** The server refuses what needs this file until it is restored by hand, or emptied. */
export const Blocked = meta.story({ args: { notices: [{ file: 'devices', restored: false, at }] } })
export const Several = meta.story({
  args: { notices: [{ file: 'devices', restored: false, at }, { file: 'config', restored: true, at }, { file: 'logs', restored: true, at }] },
})
export const StartingOver = meta.story({
  args: { notices: [{ file: 'devices', restored: false, at }] },
  // its dialog would cover the docs page
  tags: ['!autodocs'],
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Start over empty' }))
    const dialog = await screen.findByRole('dialog', { name: 'Start over with an empty devices.json?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Start over empty' }))
    await expect(args.onStartOver).toHaveBeenCalledWith('devices')
  },
})
