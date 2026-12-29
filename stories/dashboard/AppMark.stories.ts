import { h } from 'vue'
import preview from '../../.storybook/preview'
import AppMark from '../../app/components/AppMark.vue'

const meta = preview.meta({
  title: 'Dashboard/AppMark',
  component: AppMark,
})

export const Header = meta.story()
/** The login page shows it larger. */
export const Login = meta.story({ render: () => () => h(AppMark, { class: 'size-12 rounded-xl' }) })
