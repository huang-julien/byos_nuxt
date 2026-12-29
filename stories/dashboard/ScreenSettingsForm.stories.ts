import { h, ref } from 'vue'
import { expect, fn, screen } from 'storybook/test'
import { defaultSettings } from '../../shared/byos'
import type { ScreenSettings } from '../../shared/byos'
import preview from '../../.storybook/preview'
import ScreenSettingsForm from '../../app/components/ScreenSettingsForm.vue'
import { SCREEN_TYPES } from '../../shared/screens'

const meta = preview.meta({
  title: 'Dashboard/ScreenSettingsForm',
  component: ScreenSettingsForm,
  args: { fields: SCREEN_TYPES.weather!.fields, modelValue: {}, onAddConnection: fn() },
  // the form changes the settings it is given: the story keeps them, and shows them below
  render: args => ({
    setup() {
      const settings = ref({ ...defaultSettings(args.fields), ...args.saved })
      return () => h('form', { style: 'max-width: 24rem' }, [
        h(ScreenSettingsForm, { ...args, 'modelValue': settings.value, 'onUpdate:modelValue': (value: ScreenSettings) => settings.value = value }),
        h('pre', { class: 'mt-6 rounded bg-elevated p-3 text-xs' }, JSON.stringify(settings.value, null, 2)),
      ])
    },
  }),
})

/** A text and a select. */
export const Weather = meta.story()
/** A switch. */
export const Clock = meta.story({ args: { fields: SCREEN_TYPES.clock!.fields } })
/** An address with a help text, and a number with bounds. */
export const NewsFeed = meta.story({ args: { fields: SCREEN_TYPES.rss!.fields } })
/** A text of several lines. */
export const Note = meta.story({ args: { fields: SCREEN_TYPES.note!.fields } })
/** A password that is saved, for an address: a change of server asks for it again. */
export const SavedPassword = meta.story({
  args: {
    fields: [
      { key: 'url', label: 'Address', type: 'url', default: 'http://pi.hole' },
      { key: 'password', label: 'Password', type: 'password', required: true },
    ],
    saved: { url: 'http://pi.hole', password: true },
  },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByLabelText(/^Password/)).toHaveValue('Saved')
    await userEvent.type(canvas.getByRole('textbox', { name: /Address/ }), '.lan')
    await expect(canvas.getByText('Enter it again: the address is on another server now.')).toBeVisible()
    await expect(canvas.getByLabelText(/^Password/)).toBeRequired()
  },
})
/** A connection that other screens can use too. */
export const Connection = meta.story({
  args: {
    fields: [{ key: 'server', label: 'Umami', type: 'connection', connection: 'umami' }],
    connections: [{ id: 'home', type: 'umami', name: 'Home', revision: 1, settings: {} }],
    envConnections: ['umami'],
    connectionTypes: ['umami'],
  },
})
/** What the browser refuses to send while it is empty. */
export const Required = meta.story({
  args: {
    fields: [
      { key: 'days', label: 'Days', type: 'number', default: 7, required: true },
      { key: 'unit', label: 'Unit', type: 'select', default: '', required: true, options: [{ label: 'Day', value: 'day' }, { label: 'Hour', value: 'hour' }] },
    ],
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const form = canvasElement.querySelector('form')!
    await expect(form.checkValidity()).toBe(false)
    await userEvent.click(canvas.getByRole('combobox', { name: /Unit/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'Hour' }))
    await expect(form.checkValidity()).toBe(true)
    await userEvent.clear(canvas.getByLabelText(/^Days/))
    await userEvent.tab()
    await expect(form.checkValidity()).toBe(false)
  },
})
export const NoSettings = meta.story({ args: { fields: [] } })
