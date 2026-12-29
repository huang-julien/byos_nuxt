import type { ByosConfig } from '#byos'

// The `app.config.ts` of an app that extends this one
export default {
  byos: {
    screens: {
      pihole: {
        label: 'Pi-hole',
        description: 'What was blocked today.',
        icon: 'i-lucide-shield',
        fields: [
          { key: 'url', label: 'Address', type: 'url', default: '' },
          { key: 'password', label: 'Password', type: 'password' },
        ],
      },
      clock: {
        label: 'My clock',
        description: 'Another clock.',
        icon: 'i-lucide-watch',
        fields: [{ key: 'zone', label: 'Zone', type: 'text', default: 'UTC' }],
      },
      hidden: false,
      stats: {
        label: 'Stats',
        description: 'Numbers of a server.',
        icon: 'i-lucide-chart-line',
        fields: [
          { key: 'server', label: 'Server', type: 'connection', connection: 'umami' },
          { key: 'site', label: 'Site', type: 'text', default: '' },
          { key: 'days', label: 'Days', type: 'number', default: 7, min: 1, max: 30 },
          { key: 'chart', label: 'Chart', type: 'toggle', default: true },
          { key: 'unit', label: 'Unit', type: 'select', default: 'day', options: [{ label: 'Day', value: 'day' }, { label: 'Hour', value: 'hour' }] },
        ],
      },
    },
    connections: {
      umami: {
        label: 'Umami',
        icon: 'i-lucide-server',
        env: 'umami',
        fields: [
          { key: 'url', label: 'Address', type: 'url', default: '' },
          { key: 'password', label: 'Password', type: 'password' },
        ],
      },
      plain: { label: 'Plain', icon: 'i-lucide-plug', fields: [{ key: 'host', label: 'Host', type: 'text', default: '' }] },
    },
  } satisfies ByosConfig,
}
