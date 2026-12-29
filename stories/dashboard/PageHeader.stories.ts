import { h } from 'vue'
import preview from '../../.storybook/preview'
import PageHeader from '../../app/components/PageHeader.vue'
import PageHeaderWithAction from './PageHeaderWithAction.vue'

const meta = preview.meta({
  title: 'Dashboard/PageHeader',
  component: PageHeader,
  args: { title: 'Devices', description: 'The TRMNL devices that get their screens from this server.' },
})

export const Default = meta.story()

export const WithAction = meta.story({
  render: args => () => h(PageHeaderWithAction, args),
})

export const TitleOnly = meta.story({ args: { description: undefined } })
