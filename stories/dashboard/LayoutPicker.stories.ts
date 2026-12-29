import { h, ref } from 'vue'
import { MASHUP_LAYOUTS } from '../../shared/byos'
import type { MashupLayoutName } from '../../shared/byos'
import preview from '../../.storybook/preview'
import LayoutPicker from '../../app/components/LayoutPicker.vue'
import LayoutThumbnail from '../../app/components/LayoutThumbnail.vue'

const meta = preview.meta({
  title: 'Dashboard/LayoutPicker',
  component: LayoutPicker,
  args: { modelValue: '1Lx2R' },
  render: args => ({
    setup() {
      const layout = ref(args.modelValue)
      return () => h(LayoutPicker, { 'modelValue': layout.value, 'onUpdate:modelValue': (value: MashupLayoutName) => layout.value = value })
    },
  }),
})

export const Default = meta.story()
export const FourQuadrants = meta.story({ args: { modelValue: '2x2' } })

/** The drawing of each layout on its own, with the name trmnl.com gives it. */
export const Thumbnails = meta.story({
  render: () => () => h(
    'div',
    { class: 'flex flex-wrap gap-4 text-dimmed' },
    (Object.keys(MASHUP_LAYOUTS) as MashupLayoutName[]).map(name => h('figure', { class: 'w-24 text-center' }, [
      h(LayoutThumbnail, { layout: name }),
      h('figcaption', { class: 'mt-1 text-xs text-muted' }, name),
    ])),
  ),
})
