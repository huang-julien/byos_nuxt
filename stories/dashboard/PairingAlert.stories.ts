import preview from '../../.storybook/preview'
import PairingAlert from '../../app/components/PairingAlert.vue'

const meta = preview.meta({
  title: 'Dashboard/PairingAlert',
  component: PairingAlert,
  args: { left: '14:32', origin: 'http://192.168.1.20:3000' },
})

export const Open = meta.story()
export const AboutToClose = meta.story({ args: { left: '0:09' } })
export const LongAddress = meta.story({ args: { origin: 'https://trmnl.home.example.org/screens/byos' } })
