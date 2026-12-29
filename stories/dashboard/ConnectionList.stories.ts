import { expect, fn } from 'storybook/test'
import preview from '../../.storybook/preview'
import ConnectionList from '../../app/components/ConnectionList.vue'
import type { ListedConnection } from '../../app/components/ConnectionList.vue'

const unused: ListedConnection = { id: 'work', name: 'Work', type: 'Umami', icon: 'i-lucide-chart-line', screens: [] }
const used: ListedConnection = { ...unused, id: 'home', name: 'Home', screens: ['Visits', 'Visits of the blog'] }
const env: ListedConnection = { ...unused, id: 'env', name: 'Umami', state: 'env', screens: ['All visits'] }
const unavailable: ListedConnection = { id: 'old', name: 'Old server', type: 'plausible', icon: 'i-lucide-unplug', state: 'unavailable', screens: [] }

const meta = preview.meta({
  title: 'Dashboard/ConnectionList',
  component: ConnectionList,
  args: { connections: [unused], onEdit: fn(), onRemove: fn() },
})

export const Unused = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Edit Work' }))
    await expect(args.onEdit).toHaveBeenCalledWith('work')
    await userEvent.click(canvas.getByRole('button', { name: 'Delete Work' }))
    await expect(args.onRemove).toHaveBeenCalledWith('work')
  },
})
/** It cannot be deleted, and says which screens use it. */
export const InUse = meta.story({
  args: { connections: [used] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Delete Home' })).toBeDisabled()
  },
})
/** It cannot be changed here. */
export const FromTheEnvironment = meta.story({
  args: { connections: [env] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Set by the environment')).toBeVisible()
    await expect(canvas.queryAllByRole('button')).toHaveLength(0)
  },
})
/** Its type is gone from the app: it can only be deleted. */
export const Unavailable = meta.story({
  args: { connections: [unavailable] },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.queryByRole('button', { name: 'Edit Old server' })).toBeNull()
    await userEvent.click(canvas.getByRole('button', { name: 'Delete Old server' }))
    await expect(args.onRemove).toHaveBeenCalledWith('old')
  },
})
export const Several = meta.story({ args: { connections: [env, used, unused, unavailable] } })
export const LongName = meta.story({
  args: { connections: [{ ...used, name: 'The analytics of the whole family, on the server in the cellar', screens: ['Visits', 'Visits of the blog', 'Visits of the shop', 'Pages people read the most'] }] },
})
