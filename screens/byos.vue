<script setup lang="ts">
import { ssrRenderComponent } from 'vue/server-renderer'
import type { ComponentInternalInstance } from 'vue'
import { TrmnlScreen } from '#components'
import { mashupLayout } from '#byos'

type Setting = string | number | boolean
type ScreenProps = Record<string, Setting | { id: string, key: string, name: string, settings: Record<string, Setting> } | null>
const props = defineProps<{ item?: string, draft?: { type: string, settings: ScreenProps } }>()

const resolved = props.draft ? { kind: 'screen' as const, ...props.draft } : await resolveByosItem(props.item || '')
if (!resolved) throw createError({ statusCode: 404, message: `"${props.item}" was removed in the dashboard` })

const layout = resolved.kind === 'mashup' ? mashupLayout(resolved.layout) : undefined
let index = 0
const groups = resolved.kind === 'mashup'
  ? layout!.groups.map(group => group.map(slot => ({ ...slot, part: resolved.parts[index++] })))
  : []

const secrets = byosSecretFilter(resolved.kind === 'mashup' ? resolved.parts.filter(part => part !== null) : [resolved])
if (import.meta.dev) {
  useNuxtApp().vueApp.config.warnHandler = (message, _instance, trace) => console.warn(secrets.inText(`[Vue warn]: ${message}${trace}`))
}

type Rendered = Awaited<ReturnType<typeof ssrRenderComponent>>
const settle = async (rendered: Rendered): Promise<Rendered> =>
  Promise.all(rendered.map(async item => typeof item === 'string' ? item : settle(await item)))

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
