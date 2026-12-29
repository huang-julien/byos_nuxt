import preview from '../../.storybook/preview'
import DeviceStatus from '../../app/components/DeviceStatus.vue'

const now = Date.parse('2026-12-28T18:00:00Z')
const status = {
  friendlyId: 'CBA595',
  model: 'og_plus',
  width: 800,
  height: 480,
  firmware: '1.7.8',
  battery: 3.92,
  rssi: -61,
  seen: '2026-12-28T17:57:00Z',
}

const meta = preview.meta({
  title: 'Dashboard/DeviceStatus',
  component: DeviceStatus,
  args: { id: 'AA:BB:CC:DD:EE:01', status, now },
})

export const Healthy = meta.story()
export const LowBattery = meta.story({ args: { status: { ...status, battery: 3.12 } } })
export const SeenDaysAgo = meta.story({ args: { status: { ...status, seen: '2026-12-24T09:00:00Z' } } })
/** A firmware that sends only what it has to. */
export const Minimal = meta.story({
  args: { status: { friendlyId: 'CBA595', width: 800, height: 480, seen: '2026-12-28T17:59:50Z' } },
})
export const NeverCalled = meta.story({ args: { status: undefined } })
