import { h } from 'vue'
import preview from '../../.storybook/preview'
import ScreenFrame from '../../app/components/ScreenFrame.vue'
import ScreenArea from './ScreenArea.vue'

const content = () => h(
  'div',
  { style: 'display: flex; flex: 1; align-items: center; justify-content: center; border: 2px dashed #999;' },
  'The screen\'s content',
)

const meta = preview.meta({
  title: 'Screens/ScreenFrame',
  component: ScreenFrame,
  args: { title: 'Paris', badge: 'Rain' },
  parameters: { layout: 'centered' },
  // `parameters.view` is the part of the display the story stands in
  render: (args, { parameters }) => () => h(ScreenArea, { view: parameters.view }, () => h(ScreenFrame, args, content)),
})

export const Full = meta.story()
export const WithoutBadge = meta.story({ args: { title: 'News', badge: undefined } })
export const MutedBadge = meta.story({ args: { badgeMuted: true } })
export const HalfVertical = meta.story({ parameters: { view: 'half-vertical' } })
export const HalfHorizontal = meta.story({ parameters: { view: 'half-horizontal' } })
export const Quadrant = meta.story({ parameters: { view: 'quadrant' } })
