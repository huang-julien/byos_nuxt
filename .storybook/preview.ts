import addonA11y from '@storybook/addon-a11y'
import addonDocs from '@storybook/addon-docs'
import { definePreview } from '@storybook-vue/nuxt'
import '../app/assets/css/main.css'

export default definePreview({
  addons: [addonDocs(), addonA11y()],
  globalTypes: {
    theme: {
      description: 'Color mode',
      toolbar: {
        title: 'Color mode',
        items: [{ value: 'light', title: 'Light', icon: 'sun' }, { value: 'dark', title: 'Dark', icon: 'moon' }],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' },
  decorators: [
    (story, { globals }) => {
      document.documentElement.classList.toggle('dark', globals.theme === 'dark')
      document.documentElement.classList.toggle('light', globals.theme !== 'dark')
      return story()
    },
  ],
  parameters: {
    layout: 'padded',
    // the docs page stays light: only the stories in it follow the color mode
    docs: { canvas: { className: 'bg-default!' } },
    options: {
      storySort: { order: ['Design system', 'Dashboard', 'Screens', 'Pages'] },
    },
  },
  tags: ['autodocs'],
})
