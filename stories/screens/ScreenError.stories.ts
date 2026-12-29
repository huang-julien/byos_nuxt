import { h } from 'vue'
import preview from '../../.storybook/preview'
import ScreenError from '../../app/components/ScreenError.vue'
import ScreenFrame from '../../app/components/ScreenFrame.vue'
import ScreenArea from './ScreenArea.vue'

const meta = preview.meta({
  title: 'Screens/ScreenError',
  component: ScreenError,
  args: { title: 'No weather', message: 'api.open-meteo.com answered 503' },
  parameters: { layout: 'centered' },
  // as a screen shows it: inside its frame
  render: (args, { parameters }) => () =>
    h(ScreenArea, { view: parameters.view }, () => h(ScreenFrame, { title: 'Weather' }, () => h(ScreenError, args))),
})

export const Full = meta.story()
/** What a screen says until it is set up. */
export const NotSetUp = meta.story({ args: { title: 'No headlines', message: 'Set the address of a feed in the dashboard' } })
export const HalfVertical = meta.story({ parameters: { view: 'half-vertical' } })
export const HalfHorizontal = meta.story({ parameters: { view: 'half-horizontal' } })
export const Quadrant = meta.story({ parameters: { view: 'quadrant' } })
