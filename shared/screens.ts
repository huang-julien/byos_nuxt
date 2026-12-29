import type { ScreenType } from './byos'

/**
 * The form of each built-in screen. `byos.screens` in `app.config.ts` adds others, and replaces or hides these.
 * They are not in `app.config.ts` themselves: Nuxt would merge the fields of a replaced form into the new one.
 */
export const SCREEN_TYPES: Record<string, ScreenType> = {
  clock: {
    label: 'Clock',
    description: 'The time and the date, in large type.',
    icon: 'i-lucide-clock',
    fields: [
      { key: 'timeZone', label: 'Time zone', type: 'text', default: '', placeholder: 'Europe/Paris', help: 'An IANA name. Empty: the time zone of the server.' },
      { key: 'hour12', label: '12-hour clock', type: 'toggle', default: false },
      { key: 'locale', label: 'Language of the date', type: 'text', default: 'en-GB', placeholder: 'en-GB' },
    ],
  },
  weather: {
    label: 'Weather',
    description: 'Current weather and the next days, from Open-Meteo. No account needed.',
    icon: 'i-lucide-cloud-sun',
    fields: [
      { key: 'city', label: 'City', type: 'text', default: 'Paris', placeholder: 'Paris', required: true },
      {
        key: 'units',
        label: 'Units',
        type: 'select',
        default: 'metric',
        options: [{ label: 'Celsius, km/h', value: 'metric' }, { label: 'Fahrenheit, mph', value: 'imperial' }],
      },
    ],
  },
  rss: {
    label: 'News feed',
    description: 'The latest headlines of an RSS or Atom feed.',
    icon: 'i-lucide-rss',
    fields: [
      { key: 'title', label: 'Title', type: 'text', default: '', help: 'Empty: the title of the feed.' },
      { key: 'url', label: 'Feed address', type: 'url', default: 'https://news.ycombinator.com/rss', required: true },
      { key: 'count', label: 'Headlines', type: 'number', default: 7, min: 1, max: 12 },
    ],
  },
  note: {
    label: 'Note',
    description: 'A text of your own: a reminder, a quote, the Wi-Fi password for your guests.',
    icon: 'i-lucide-sticky-note',
    fields: [
      { key: 'title', label: 'Title', type: 'text', default: '' },
      { key: 'text', label: 'Text', type: 'textarea', default: 'Hello from byos-nuxt' },
      {
        key: 'align',
        label: 'Alignment',
        type: 'select',
        default: 'center',
        options: [{ label: 'Centered', value: 'center' }, { label: 'Left', value: 'left' }],
      },
    ],
  },
}
