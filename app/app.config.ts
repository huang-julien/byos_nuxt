export default defineAppConfig({
  byos: { title: 'byos-nuxt' },
  ui: {
    colors: { primary: 'green', neutral: 'neutral' },
    alert: {
      // the icon and the tint carry the color: colored text on its own tint is hard to read
      slots: { title: 'text-highlighted', description: 'text-toned opacity-100' },
    },
    badge: { defaultVariants: { color: 'neutral', variant: 'soft' } },
    button: {
      compoundVariants: [
        // the default hover and tint are too light for their label in light mode
        { color: 'primary', variant: 'solid', class: 'hover:bg-(--ui-color-primary-800) active:bg-(--ui-color-primary-800) dark:hover:bg-primary/85 dark:active:bg-primary/85' },
        { color: 'primary', variant: 'soft', class: 'text-(--ui-color-primary-800) dark:text-primary' },
        { color: 'error', variant: 'solid', class: 'hover:bg-error/90 active:bg-error/90' },
      ],
    },
    card: { slots: { title: 'font-medium' } },
    modal: { slots: { title: 'text-lg font-medium' } },
    pageHeader: {
      slots: {
        root: 'pt-0 pb-6',
        wrapper: 'flex-row flex-wrap items-center justify-between',
        title: 'font-medium',
        description: 'text-base',
      },
      variants: { title: { true: { description: 'mt-2' } } },
    },
  },
})
