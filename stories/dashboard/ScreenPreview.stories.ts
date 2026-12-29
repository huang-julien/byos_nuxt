import { h } from 'vue'
import preview from '../../.storybook/preview'
import ScreenPreview from '../../app/components/ScreenPreview.vue'
import weather from '../assets/weather.png'

const meta = preview.meta({
  title: 'Dashboard/ScreenPreview',
  component: ScreenPreview,
  args: { src: weather, alt: 'Weather in Paris' },
  render: args => () => h('div', { style: 'max-width: 24rem' }, h(ScreenPreview, args)),
})

export const Image = meta.story()
export const Nothing = meta.story({ args: { src: undefined } })
export const Failed = meta.story({ args: { src: '/this-image-does-not-exist.png' } })
