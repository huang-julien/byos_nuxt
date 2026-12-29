import { H3 } from 'nitro/h3'
import type { Storage } from 'unstorage'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Config, ScreenSettings, State } from '#byos'
import saveConfig from '../server/api/admin/config.put'
import previewDraft from '../server/api/admin/preview.post'
import readState from '../server/api/admin/state.get'
import { resolveByosItem, screenFiles } from '../server/utils/byos/byos'
import { screenType } from '../server/utils/byos/config'
import { byosSecretFilter } from '../server/utils/byos/secrets'
import { mountByos } from './stubs/storage'

const SECRET = 'hunter2 & "co"'
const URL = 'http://pi.hole:8080/admin'

const config = vi.hoisted(() => ({
  appSecret: 'a-secret-that-is-only-used-by-tests',
  app: { baseURL: '/' },
  screens: ['pihole', 'note', 'clock', 'hidden'],
  trmnl: { imagePath: '/trmnl/image', refreshRate: 300 },
}))
vi.mock('nuxt/internal/server-runtime-config', () => ({ useRuntimeConfig: () => config }))
const drawn = vi.hoisted(() => [] as Array<{ name: string, props: { draft?: { settings: ScreenSettings } } }>)
vi.mock('#trmnl/screens', () => ({
  renderTrmnlScreenHtml: async (name: string, props: object) => {
    drawn.push({ name, props })
    return null
  },
}))

const app = new H3()
app.get('/state', readState as never)
app.put('/config', saveConfig as never)
app.post('/preview', previewDraft as never)

const answers: string[] = []
async function send(method: string, path: string, body?: object) {
  const response = await app.fetch(new Request(`http://byos.local${path}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }))
  const text = await response.text()
  answers.push(text)
  return { status: response.status, json: text ? JSON.parse(text) : undefined }
}
const current = async () => ((await send('GET', '/state')).json as State).config
const save = (config: Config) => send('PUT', '/config', config)
/** Saves the config as the dashboard has it, with other settings for the Pi-hole. */
async function change(settings: ScreenSettings) {
  const config = await current()
  config.screens[0]!.settings = { ...config.screens[0]!.settings, ...settings }
  return save(config)
}
const stored = async () => (await storage.getItem<Config>('config.json'))!.screens[0]!.settings.password
const preview = (settings: ScreenSettings, id = 'pi') => send('POST', `/preview?type=pihole&id=${id}`, settings)
const previewed = () => drawn.at(-1)?.props.draft?.settings.password

let storage: Storage
beforeEach(async () => {
  config.screens = ['pihole', 'note', 'clock', 'hidden']
  drawn.length = 0
  answers.length = 0
  storage = mountByos()
  await storage.setItem('config.json', {
    version: 1,
    revision: 3,
    screens: [
      { id: 'pi', type: 'pihole', name: 'Pi-hole', settings: { url: URL, password: SECRET } },
      { id: 'note', type: 'note', name: 'Note', settings: {} },
    ],
  })
})

describe('a saved password', () => {
  it('is never sent back, whatever the answer', async () => {
    const before = await current()
    expect(before.screens[0]!.settings).toEqual({ url: URL, password: true })
    expect((await save(before)).json.screens[0].settings.password).toBe(true)
    expect(await save(before)).toMatchObject({ status: 409, json: { config: { screens: [{ settings: { password: true } }, {}] } } })
    expect((await change({ url: 'http://evil.example' })).status).toBe(400)
    config.screens = ['note']
    expect((await current()).screens[0]).toEqual({ id: 'pi', type: 'pihole', name: 'Pi-hole', settings: {}, unavailable: true })
    expect(answers.join()).not.toContain('hunter2')
  })

  it('stays when it is left alone', async () => {
    const config = await current()
    config.screens[0]!.name = 'Renamed'
    config.screens[1]!.settings.text = 'Changed'
    expect((await save(config)).status).toBe(200)
    expect(await stored()).toBe(SECRET)
    for (const password of [true, '']) {
      await change({ password })
      expect(await stored()).toBe(SECRET)
    }
    const without = await current()
    without.screens[0]!.settings = { url: URL }
    await save(without)
    expect(await stored()).toBe(SECRET)
  })

  it('stays after a save on the latest revision that follows a refused one', async () => {
    const mine = await current()
    await change({ password: 'from another tab' })
    const { json } = await save(mine)
    expect((await save({ ...mine, revision: json.config.revision })).status).toBe(200)
    expect(await stored()).toBe('from another tab')
  })

  it('is replaced, and cleared only when asked', async () => {
    await change({ password: 'new' })
    expect(await stored()).toBe('new')
    expect((await change({ password: false })).json.screens[0].settings.password).toBe(false)
    expect(await stored()).toBe('')
  })

  it('stays while its screen is not in the build', async () => {
    config.screens = ['note']
    expect((await save(await current())).status).toBe(200)
    config.screens = ['pihole', 'note']
    expect(await stored()).toBe(SECRET)
    expect((await current()).screens[0]!.settings).toEqual({ url: URL, password: true })
  })

  it('stays when its screen came back since the dashboard was loaded', async () => {
    config.screens = ['note']
    const stale = await current()
    config.screens = ['pihole', 'note']
    expect(stale.screens[0]).toMatchObject({ unavailable: true, settings: {} })
    expect((await save(stale)).status).toBe(200)
    expect(await stored()).toBe(SECRET)
    expect((await current()).screens[0]!.settings).toEqual({ url: URL, password: true })
  })

  it('does not follow the address to another server', async () => {
    for (const url of ['http://evil.example/admin', 'http://pi.hole/admin', 'https://pi.hole:8080/', 'http://pi.hole:8080@evil.example/', '', 'pi.hole']) {
      expect(await change({ url }), url).toMatchObject({ status: 400, json: { message: expect.stringContaining('Enter "Password" again') } })
      expect((await preview({ url, password: true })).status, url).toBe(400)
    }
    const without = await current()
    without.screens[0]!.settings = { password: true }
    expect((await save(without)).status).toBe(400)
    expect(await stored()).toBe(SECRET)
    expect(drawn).toEqual([])

    expect((await change({ url: 'http://pi.hole:8080/other' })).status).toBe(200)
    expect((await change({ url: 'http://new.example', password: 'new' })).status).toBe(200)
    expect(await stored()).toBe('new')
    expect((await change({ url: 'http://other.example', password: false })).status).toBe(200)
  })

  it('does not go to a screen of another kind, or to another screen', async () => {
    const config = await current()
    config.screens[0]!.type = 'note'
    config.screens[0]!.settings = { text: true }
    config.screens.push({ id: 'copy', type: 'pihole', name: 'Copy', settings: { url: URL, password: true } })
    expect(await save(config)).toMatchObject({ status: 400, json: { message: expect.stringContaining('not saved any more') } })
    config.screens.pop()
    expect((await save(config)).json.screens[0].settings.text).toBe('Hello from byos-nuxt')
    expect(JSON.stringify(await storage.getItem('config.json'))).not.toContain('hunter2')
  })

  it('is used for the preview of unsaved settings', async () => {
    await preview({ url: `${URL}/other`, password: true })
    expect(drawn.at(-1)!.name).toBe('byos')
    expect(previewed()).toBe(SECRET)
    await preview({ url: 'http://new.example', password: 'typed' })
    expect(previewed()).toBe('typed')
    await preview({ url: URL, password: false })
    expect(previewed()).toBe('')
    expect((await preview({ url: URL, password: true }, 'unknown')).status).toBe(400)
  })

  it('is refused when it would be cut, without being repeated', async () => {
    const { status, json } = await change({ password: 'x'.repeat(2001) })
    expect(status).toBe(400)
    expect(json.message).toContain('"Password" of the screen "Pi-hole" is longer than 2000')
    expect(json.message).not.toContain('xxx')
  })

  it('reaches its screen, and is taken out of what that throws', async () => {
    const screen = await resolveByosItem('screen:pi') as { type: string, settings: ScreenSettings }
    expect(screen.settings.password).toBe(SECRET)
    const { inError, inText } = byosSecretFilter([screen])
    const error = inError(Object.assign(new TypeError(`Bad ${SECRET}`, { cause: new Error(`At /?key=${encodeURIComponent(SECRET)}`) }), { statusCode: 418 })) as Error
    expect(error).toMatchObject({ message: 'Bad •••', statusCode: 418, cause: { message: 'At /?key=•••' } })
    expect(`${error.stack}${(error.cause as Error).stack}${inText(JSON.stringify(screen))}`).not.toContain('hunter2')
  })
})

describe('the forms of the app config', () => {
  it('replace a built-in one whole, hide a screen, and leave the others', () => {
    expect(screenType('clock')!.fields.map(({ key }) => key)).toEqual(['zone'])
    expect(screenType('note')!.label).toBe('Note')
    expect(screenType('toString')).toBeUndefined()
    expect(screenFiles()).toEqual(['pihole', 'note', 'clock'])
  })
})
