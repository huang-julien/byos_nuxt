import { h } from 'vue'
import preview from '../../.storybook/preview'
import EmptyState from '../../app/components/EmptyState.vue'

const meta = preview.meta({
  title: 'Dashboard/EmptyState',
  component: EmptyState,
  args: { icon: 'i-lucide-monitor-off', title: 'No device yet' },
  render: args => () => h(EmptyState, args, () => 'Open pairing, then point your TRMNL at this server from its Wi-Fi setup screen.'),
})

export const NoDevice = meta.story()

export const NoMashup = meta.story({
  args: { icon: 'i-lucide-layout-grid', title: 'No mashup yet' },
  render: args => () => h(EmptyState, args, () => 'A new mashup is added to the Default playlist.'),
})
