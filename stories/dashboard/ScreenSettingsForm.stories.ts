import { h, ref } from 'vue'
import type { ScreenField, ScreenSettings } from '../../shared/byos'
import preview from '../../.storybook/preview'
import ScreenSettingsForm from '../../app/components/ScreenSettingsForm.vue'
import { SCREEN_TYPES } from '../../shared/screens'

const defaults = (fields: ScreenField[]): ScreenSettings => Object.fromEntries(fields.map(field => [field.key, field.default]))

const meta = preview.meta({
  title: 'Dashboard/ScreenSettingsForm',
  component: ScreenSettingsForm,
  args: { fields: SCREEN_TYPES.weather!.fields, modelValue: {} },
  // the form changes the settings it is given: the story keeps them, and shows them below
  render: args => ({
    setup() {
      const settings = ref(defaults(args.fields))
      return () => h('div', { style: 'max-width: 24rem' }, [
        h(ScreenSettingsForm, { 'fields': args.fields, 'modelValue': settings.value, 'onUpdate:modelValue': (value: ScreenSettings) => settings.value = value }),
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
export const NoSettings = meta.story({ args: { fields: [] } })
