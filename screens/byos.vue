<script setup lang="ts">
import { ssrRenderComponent } from 'vue/server-renderer'
import type { ComponentInternalInstance } from 'vue'
import { TrmnlScreen } from '#components'
import { mashupLayout } from '#byos'

// What the dashboard saved under a playlist ref: a configured screen, or a mashup of them.
// It is read here, at render time, so the image URL a device gets only carries the ref.
// A screen gets its connections with their passwords, as props: they are not in that URL either.
// `draft` is a screen that is not saved yet: only a preview passes it, and a preview has no URL.
type Setting = string | number | boolean
type ScreenProps = Record<string, Setting | { id: string, key: string, name: string, settings: Record<string, Setting> } | null>
const props = defineProps<{ item?: string, draft?: { type: string, settings: ScreenProps } }>()

// server utils, auto-imported by nuxt-trmnl: these are the ones of the server, and an explicit import would be a copy
const resolved = props.draft ? { kind: 'screen' as const, ...props.draft } : await resolveByosItem(props.item || '')
if (!resolved) throw createError({ statusCode: 404, message: `"${props.item}" was removed in the dashboard` })

const layout = resolved.kind === 'mashup' ? mashupLayout(resolved.layout) : undefined
let index = 0
const groups = resolved.kind === 'mashup'
  ? layout!.groups.map(group => group.map(slot => ({ ...slot, part: resolved.parts[index++] })))
  : []

// what a screen throws, or Vue warns about, can hold its passwords: nuxt-trmnl logs it, and draws it on the device
const secrets = byosSecretFilter(resolved.kind === 'mashup' ? resolved.parts.filter(part => part !== null) : [resolved])
if (import.meta.dev) {
  useNuxtApp().vueApp.config.warnHandler = (message, _instance, trace) => console.warn(secrets.inText(`[Vue warn]: ${message}${trace}`))
}

type Rendered = Awaited<ReturnType<typeof ssrRenderComponent>>
const settle = async (rendered: Rendered): Promise<Rendered> =>
  Promise.all(rendered.map(async item => typeof item === 'string' ? item : settle(await item)))

// a <TrmnlScreen> that throws would replace the whole mashup: each one is rendered here to the end, or replaced alone
const ScreenPart = defineComponent({
  props: { name: { type: String, required: true }, props: { type: Object }, view: { type: String } },
  setup() {
    const failures: unknown[] = []
    onErrorCaptured((error) => {
      failures.push(error)
      return false
    })
    return { failures }
  },
  ssrRender(part: { name: string, props?: object, view?: string, failures: unknown[] }, push: (item: Promise<Rendered>) => void, instance: ComponentInternalInstance) {
    const draw = async (name: string, props?: object) =>
      settle(await ssrRenderComponent(TrmnlScreen, { name, props, view: part.view }, null, instance))
    push(draw(part.name, part.props)
      .catch((error: unknown) => {
        part.failures.push(error)
        return []
      })
      .then((drawn) => {
        if (!part.failures.length) return drawn
        const error = secrets.inError(part.failures[0])
        if (resolved.kind === 'screen') throw error
        console.error(`[byos] Screen "${part.name}" could not be rendered:`, error)
        const message = (error instanceof Error ? error.message : String(error)).slice(0, 120)
        return draw('welcome', { failed: { title: `"${part.name}" failed`, message } })
      }))
  },
})
</script>

<template>
  <ScreenPart v-if="resolved!.kind === 'screen'" :name="resolved!.type" :props="resolved!.settings" />
  <div v-else class="mashup" :class="layout!.direction">
    <div v-for="(group, g) in groups" :key="g" class="group">
      <template v-for="(slot, s) in group" :key="s">
        <ScreenPart v-if="slot.part" :name="slot.part.type" :props="slot.part.settings" :view="slot.view" />
        <TrmnlScreen v-else name="welcome" :props="{ empty: true }" :view="slot.view" />
      </template>
    </div>
  </div>
</template>

<style scoped>
.mashup {
  display: flex;
  width: 100%;
  height: 100%;
  background: #fff;
}
.mashup.row {
  flex-direction: row;
}
.mashup.column {
  flex-direction: column;
}
.group {
  display: flex;
}
.row > .group {
  flex-direction: column;
}
.column > .group {
  flex-direction: row;
}
</style>
