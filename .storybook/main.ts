import { defineMain } from '@storybook-vue/nuxt/node'

export default defineMain({
  stories: ['../stories/**/*.mdx', '../stories/**/*.stories.ts'],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y'],
  framework: '@storybook-vue/nuxt',
})
