import { expect, fn, screen, within } from 'storybook/test'
import preview from '../../.storybook/preview'
import ImportNotice from '../../app/components/ImportNotice.vue'

const meta = preview.meta({
  title: 'Dashboard/ImportNotice',
  component: ImportNotice,
  args: {
    status: { state: 'failed', error: 'my-app.json has no list of clocks', warnings: [] },
    onRetry: fn(),
    onSkip: fn(),
    onDismiss: fn(),
  },
})

/** Nothing can be read or saved until it is run again or skipped: the layout shows no page below. */
export const Failed = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }))
    await expect(args.onRetry).toHaveBeenCalledOnce()
  },
})
export const TryingAgain = meta.story({ args: { loading: true } })
export const LongError = meta.story({
  args: { status: { state: 'failed', error: `The device "AA:BB:CC:DD:EE:01" has no key. ${'/home/me/trmnl/data/'.repeat(12)}devices.json`, warnings: [] } },
})
export const Warnings = meta.story({
  args: { status: { state: 'done', warnings: ['The weather was not imported', 'The device "Kitchen" lost its last status'] } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Dismiss' }))
    await expect(args.onDismiss).toHaveBeenCalledOnce()
  },
})
export const Skipping = meta.story({
  // its dialog would cover the docs page
  tags: ['!autodocs'],
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Start without importing' }))
    const dialog = await screen.findByRole('dialog', { name: 'Start without importing?' })
    await expect(args.onSkip).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Start without importing' }))
    await expect(args.onSkip).toHaveBeenCalledOnce()
  },
})
