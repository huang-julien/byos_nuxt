import { h } from 'vue'
import preview from '../../.storybook/preview'
import ScreenTypeCard from '../../app/components/ScreenTypeCard.vue'
import { SCREEN_TYPES } from '../../shared/screens'

const meta = preview.meta({
  title: 'Dashboard/ScreenTypeCard',
  component: ScreenTypeCard,
  args: { label: SCREEN_TYPES.weather!.label, description: SCREEN_TYPES.weather!.description, icon: SCREEN_TYPES.weather!.icon },
  render: args => () => h('div', { style: 'max-width: 28rem; display: grid' }, h(ScreenTypeCard, args)),
})

export const Weather = meta.story()
/** A file of `screens/` that has no form: its path stands in for a description. */
export const OwnScreen = meta.story({
  args: { label: 'Pihole', description: 'screens/pihole.vue', icon: 'i-lucide-file-code' },
})

/** Every built-in screen, as the Screens page lists them. */
export const All = meta.story({
  render: () => () => h(
    'div',
    { class: 'grid gap-2 sm:grid-cols-2' },
    Object.values(SCREEN_TYPES).map(type => h(ScreenTypeCard, { label: type.label, description: type.description, icon: type.icon })),
  ),
})
