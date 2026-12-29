import { h } from 'vue'
import preview from '../../.storybook/preview'
import ScreenCard from '../../app/components/ScreenCard.vue'
import clock from '../assets/clock.png'
import weather from '../assets/weather.png'

const meta = preview.meta({
  title: 'Dashboard/ScreenCard',
  component: ScreenCard,
  args: {
    name: 'Paris',
    detail: 'Weather · In 1 playlist and 3 mashups',
    icon: 'i-lucide-cloud-sun',
    preview: weather,
  },
  render: args => () => h('div', { style: 'max-width: 20rem; display: grid' }, h(ScreenCard, args)),
})

export const Used = meta.story()
export const Unused = meta.story({
  args: { name: 'Clock', detail: 'Clock · Not in a playlist', icon: 'i-lucide-clock', preview: clock },
})
export const FailedPreview = meta.story({ args: { preview: '/this-image-does-not-exist.png' } })
/** The file of the screen is gone from `screens/`: it can only be deleted. */
export const NotInThisBuild = meta.story({
  args: { name: 'Bins', detail: 'garbage: not in this build · In 1 playlist', icon: 'i-lucide-file-code', note: 'garbage: not in this build' },
})
