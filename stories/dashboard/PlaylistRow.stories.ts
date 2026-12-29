import { h } from 'vue'
import { fn } from 'storybook/test'
import preview from '../../.storybook/preview'
import PlaylistRow from '../../app/components/PlaylistRow.vue'
import mashup from '../assets/mashup.png'
import weather from '../assets/weather.png'

const meta = preview.meta({
  title: 'Dashboard/PlaylistRow',
  component: PlaylistRow,
  args: {
    'name': 'Paris',
    'detail': 'Weather',
    'preview': weather,
    'minutes': null,
    'defaultMinutes': 5,
    'onUpdate:minutes': fn(),
    'onMove': fn(),
    'onRemove': fn(),
  },
  // a row is an item of a list
  render: args => () => h('ol', { class: 'divide-y divide-default rounded-lg border border-default bg-default' }, h(PlaylistRow, args)),
})

export const DefaultDuration = meta.story()
export const OwnDuration = meta.story({ args: { name: 'Morning', detail: 'Mashup', preview: mashup, minutes: 10 } })
export const First = meta.story({ args: { first: true } })
export const Last = meta.story({ args: { last: true } })
/** The slot for the playlist the device has on trmnl.com. */
export const Cloud = meta.story({
  args: { name: 'trmnl.com playlist', detail: 'The next screen of the device on trmnl.com', cloud: true, preview: undefined },
})
export const LongName = meta.story({
  args: { name: 'The chores of the whole family, for each day of the school holidays', detail: 'Note' },
})
/** The file of the screen is gone from `screens/`. */
export const NotInThisBuild = meta.story({
  args: { name: 'Bins', detail: 'garbage: not in this build', note: 'garbage: not in this build' },
})
