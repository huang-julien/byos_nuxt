# byos-nuxt

A ready-to-use server for your [TRMNL](https://trmnl.com) e-ink display, that you host yourself.

Start it, point your TRMNL at it, and choose what it shows from a web dashboard.

It is built with [Nuxt](https://nuxt.com) 5 and [nuxt-trmnl](https://github.com/huang-julien/nuxt-trmnl), which renders screens written as Vue components.

## Features

- **Devices**: pair several TRMNL, name them, see their battery, signal, firmware, last call and logs
- **Playlists**: order and time the screens, with a playlist per device when you need one
- **Screens**: clock, weather, news feed and note, each set up from a form with a live preview
- **Mashups**: several screens on one display, in the seven layouts of trmnl.com
- **trmnl.com**: keep the playlist your device has there, as an entry of your playlist here
- **Your own screens**: a Vue file in `screens/`
- **Your own app**: [extend this one](#build-your-own-app-on-it) as a Nuxt layer

## Quick start

### With Docker

```bash
git clone <this repository> byos-nuxt && cd byos-nuxt
echo "NUXT_ADMIN_PASSWORD=choose-a-password" > .env
docker compose up -d --build
```

The dashboard is at `http://<your server>:3000`. Everything it saves is kept in the `data` volume. The variables of [Settings](#settings) can be set in `.env` too.

### With Node

Node `^22.22.0 || ^24.15.0 || >=26`, and [pnpm](https://pnpm.io).

```bash
pnpm install
pnpm build
echo "NUXT_ADMIN_PASSWORD=choose-a-password" > .env
pnpm start
```

Build on the machine that runs the server: the renderer ships a binary for the system it is built on.

## Pair your TRMNL

1. In the dashboard, open **Devices** and press **Pair a device**. Pairing stays open until you accept a device, for 15 minutes at most.
2. Hold the button on the back of your TRMNL until it shows its Wi-Fi setup screen.
3. Join the **TRMNL** Wi-Fi network with your phone and choose your home network.
4. Under "Custom server", enter the address of your server, such as `http://192.168.1.20:3000`, without a slash at the end.
5. Your TRMNL says that it is waiting, and appears in the dashboard. Accept it there, once you see that screen on the device itself.

Then add screens to its playlist: it gets the next one each time it wakes up. Until you accept it, a device only gets the waiting screen.

At most 5 devices wait at once: one more takes the place of the one that has waited longest, which then has to be [paired again](#pair-a-device-again). Remove the ones you do not know.

Each device gets its own key when it is paired, and only once.

### Pair a device again

A device that is already paired is refused, even while pairing is open. To pair one again, after a reset for example:

1. Remove it in the dashboard. Its name, playlist and trmnl.com key go with it.
2. Press **Pair a device**.
3. Reset the device, unless you just did: hold its button for 15 seconds. A shorter press opens the Wi-Fi setup screen, but the device keeps its old key and does not ask for a new one.
4. Set it up and accept it as above.

A device paired by an older version of this server has no key of its own, and is refused until it is paired again. Skip step 1 for it: it keeps its name, playlist and trmnl.com key.

## Settings

| Variable                  | Default    | Description                                                                             |
| ------------------------- | ---------- | --------------------------------------------------------------------------------------- |
| `NUXT_ADMIN_PASSWORD`     |            | Password of the dashboard. Required, 12 characters or more.                             |
| `NUXT_APP_SECRET`         | created    | Signs image URLs and logins. Created in the data directory on first start.              |
| `NUXT_DATA_DIR`           | `.data`    | Directory of what the dashboard saves, see [Storage](#storage). Always `/data` with Docker. |
| `NUXT_TRUSTED_PROXY`      | `false`    | Set to `true` behind a [reverse proxy](#behind-a-reverse-proxy).                        |
| `NUXT_ALLOW_PRIVATE_URLS` | `false`    | Set to `true` to read feeds from your local network. They are refused otherwise.        |
| `PORT`                    | `3000`     | Port of the server.                                                                     |
| `TZ`                      | the system | Time zone of the screens, unless one sets its own. `UTC` with Docker.                   |

They are read when the server starts. Everything else is set in the dashboard, and applies on the device's next refresh.

### Behind a reverse proxy

The proxy has to:

- send `X-Forwarded-Proto: https` when it serves HTTPS, so that the login cookie is `Secure`
- keep the `Host` it was asked for, or send it as `X-Forwarded-Host`: the dashboard refuses changes that come from another address
- add the address of the client at the end of `X-Forwarded-For`, for `NUXT_TRUSTED_PROXY`: an IP address without a port, anything else is ignored

`NUXT_TRUSTED_PROXY=true` counts wrong passwords by the address the proxy saw. Without it, everyone behind the proxy shares one address, and is locked out together. Set it only when the server cannot be reached around the proxy: anyone who can would choose the address they are counted under.

### Storage

Everything the dashboard saves goes through [unstorage](https://unstorage.unjs.io). By default it is kept as JSON files in the data directory (`NUXT_DATA_DIR`), next to `app-secret` when you did not set one.

- `<name>.json.bak` is the file as it was before the last save.
- `<name>.json.corrupt-<time>` is a file that was damaged, and set aside.
- `notices.json` lists the files that were restored, until you dismiss the notice in the dashboard.
- `import.json` says that [data of an earlier app](#bring-the-data-you-had) was imported, or skipped. Do not remove it. `<name>.json.before-import` is a file of that app that the import replaced.

Only one server can use a storage at a time: two would overwrite each other's changes.

To keep it somewhere else, change the driver in `server/utils/storage.ts` for [another one](https://unstorage.unjs.io/drivers), and add the package it needs. For Redis, `pnpm add ioredis`, then:

```ts
import { createStorage } from 'unstorage'
import type { Storage } from 'unstorage'
import redis from 'unstorage/drivers/redis'

export function byosStorage(): Storage {
  storage ??= createStorage({
    driver: redis({ url: process.env.REDIS_URL, base: 'byos', lib: () => import('ioredis') }),
  })
  return storage
}

let storage: Storage | undefined
```

`REDIS_URL` is read from the environment when the server starts. The driver itself is part of the build, and `lib` puts its package there too: run `pnpm build` again after you change it. With Docker, also add the variable to `environment` in `compose.yaml`. With another driver:

- **Set `NUXT_APP_SECRET` yourself.** It is needed before the storage can be read, so it is never kept there: `pnpm start` still creates one in a file of the data directory, and losing that file logs everyone out.
- The names above are keys of the storage, and a file is one of its values. Damaged ones are restored and set aside in the same way.
- Who can read the storage, and whether a save is complete when the server stops, are up to the driver. The keys of the devices are in it, [in plain text](#security).
- What you saved so far is not moved: copy each file to the key of the same name.

#### Damaged files

When a file is damaged, the server puts its backup in its place, and the dashboard tells you. The last change before that may be missing: check your devices, as one you had just removed can be back.

Without a usable backup, nothing is guessed. The dashboard says which file it is, and what needs that file stops until you act. While it is `devices` or `config`, your devices keep the image they have. You can either:

- **Restore it**: put a good copy at `<name>.json`, from a backup of your own or from the `.corrupt-<time>` file once you repaired it. It is read again at once, without a restart.
- **Start over** from the dashboard, with an empty file. For `devices`, each device then has to be [paired again](#pair-a-device-again).

A storage that cannot be reached is not a damaged one: nothing is restored or set aside, and your devices keep the image they have until it is back.

To go back to `<name>.json.bak` by hand, stop the server, copy it over `<name>.json`, and start the server again.

## Write your own screen

A screen is a Vue component in `screens/`. It is rendered on the server only, and drawn by [Takumi](https://takumi.kane.tw/docs/): it can use the CSS Takumi supports, and no JavaScript runs in it.

```html
<!-- screens/hello.vue -->
<script setup lang="ts">
defineProps<{ name?: string }>()
// 'full' on its own, or a half or a quadrant in a mashup
const { view } = useTrmnlView()
</script>

<template>
  <div class="hello">Hello {{ name }}</div>
</template>

<style scoped>
.hello {
  display: flex;
  width: 100%;
  height: 100%;
  align-items: center;
  justify-content: center;
  font-size: 80px;
}
</style>
```

It is listed under **Screens** after a new build (`pnpm build`, or `docker compose up -d --build`), or a restart of `pnpm dev`. To give it settings, describe its form in `app/app.config.ts`. Each field reaches the screen as a prop:

```ts
export default defineAppConfig({
  byos: {
    screens: {
      hello: {
        label: 'Hello',
        description: 'Greets someone.',
        icon: 'i-lucide-hand',
        fields: [{ key: 'name', label: 'Name', type: 'text', default: 'world' }],
      },
    },
  },
})
```

A field is a `text`, `textarea`, `url`, `number`, `select`, `toggle` or `password`. A `password` is given to the screen and never sent back to the browser: the dashboard only says that one is saved. It is stored [in plain text](#security). Use a `url` field for the address it is sent to, in a screen and in a [connection](#connections): when that one changes to another server, the password has to be entered again. An address in a `text` field is not checked, and the saved password follows it.

The passwords of a screen are taken out of the errors it throws. When it catches an error and draws or logs the message itself, nothing is taken out: do not show it as it is.

A screen whose file is gone from the build is kept with its settings, and marked "not in this build". Devices skip it until the file is back.

In dev (`pnpm dev`), `/__trmnl__/hello.png` previews a screen while you write it. See the [nuxt-trmnl documentation](https://huang-julien.github.io/nuxt-trmnl/screens/create) for what a screen can use.

## Build your own app on it

Another Nuxt app can use this one as a [layer](https://nuxt.com/docs/getting-started/layers), and hold only what is yours. Your screens need a version of nuxt-trmnl that reads the `screens/` of layers: 0.1.2 does not.

Clone this repository next to your app, run `pnpm install` in it, and extend it. Your app needs the same `nuxt`, `nitro`, `vue` and `vue-router`: for `nuxt`, which is a nightly, the exact version in the `pnpm-lock.yaml` of this repository. On Windows, keep both on the same drive.

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  extends: ['../byos_nuxt'],
})
```

A screen is a file of your own `screens/`, with its form in your `app/app.config.ts`:

```ts
export default defineAppConfig({
  byos: {
    title: 'My screens',
    nav: [{ label: 'Status', to: '/status', icon: 'i-lucide-activity' }],
    screens: {
      pihole: {
        label: 'Pi-hole',
        description: 'What was blocked today.',
        icon: 'i-lucide-shield',
        fields: [
          { key: 'url', label: 'Address', type: 'url', default: '', required: true },
          { key: 'password', label: 'Password', type: 'password' },
        ],
      },
      // not offered in the dashboard
      rss: false,
    },
  },
  ui: { colors: { primary: 'blue' } },
})
```

A file, or a form, with the name of a built-in one replaces it. So does any file of `app/pages/`, `app/layouts/` and `app/components/` (`AppMark` is the logo). To save somewhere else, export `byosStorage()` from a `server/utils/storage.ts` of your own, as in [Storage](#storage): your app then needs `unstorage` in its own dependencies, in the version of this repository.

These are auto-imported, in your server code and in your screens:

- `withSession` and `SessionExpired` share one login between the screens of a [connection](#keep-a-login).
- `readStore`, `writeStore` and `changeStore` keep a small JSON value under a name of yours, in the same storage. `config`, `devices`, `import`, `import-skip`, `import-staged`, `logs`, `notices`, `pairing` and `positions` are taken.
- `cachedSource` and `loadSource` keep what a screen loaded, and turn an error into a text for it.
- `fetchSource` reads a web address, up to 2 MB, and refuses private ones unless told otherwise.
- `ScreenFrame` and `ScreenError`, in screens only: the frame and the error state of the built-in ones.

Your own utils are auto-imported from the top level of your `server/utils/`, as in any Nuxt app. The directories in the `server/utils/` of this repository are internal.

### Connections

When several screens read from the same server, its address and password can be saved once, as a connection. Describe its form in `app/app.config.ts`, and use a `connection` field in the form of the screens:

```ts
export default defineAppConfig({
  byos: {
    connections: {
      umami: {
        label: 'Umami',
        icon: 'i-lucide-chart-line',
        // optional: the key of `runtimeConfig` for one that is set in the environment
        env: 'umami',
        fields: [
          { key: 'url', label: 'Address', type: 'url', default: '', required: true },
          { key: 'username', label: 'User', type: 'text', default: '' },
          { key: 'password', label: 'Password', type: 'password' },
        ],
      },
    },
    screens: {
      visits: {
        label: 'Visits',
        description: 'Who came today.',
        icon: 'i-lucide-users',
        fields: [{ key: 'server', label: 'Umami', type: 'connection', connection: 'umami' }],
      },
    },
  },
})
```

The dashboard then has a **Connections** page, where they are added, edited and deleted. It stays for as long as one is saved. One can also be added from the form of a screen.

The screen gets the connection itself as its prop, typed `Connection | null` from `#byos`:

- `settings` holds the values of its form, with the password.
- `key` changes each time the connection does, is never used again for other settings, and holds no secret. Use it in the key of `cachedSource`.
- It is `null` when the connection was removed, or when none is chosen and none is set in the environment.

With `env: 'umami'` and `runtimeConfig: { umami: { url: '', username: '', password: '' } }` in your `nuxt.config.ts`, setting `NUXT_UMAMI_URL` adds a read-only connection, with the id `env`. A screen gets it when it was chosen, or when nothing was.

A connection that a screen uses cannot be removed, unless the form of that screen is gone from `app.config.ts`: the server cannot tell then. Its type cannot be changed. The id `env` is reserved.

#### Keep a login

`withSession` logs in once for all the screens of a connection, and keeps the session in memory:

```ts
// server/utils/umami.ts
import type { Connection } from '#byos'

export const readVisits = (connection: Connection) => withSession(connection, logIn, async (token) => {
  const response = await fetch(new URL('/api/websites', String(connection.settings.url)), { headers: { authorization: `Bearer ${token}` } })
  // logs in again, and calls this once more
  if (response.status === 401) throw new SessionExpired()
  return response.json()
})

async function logIn({ settings: { url, username, password } }: Connection) {
  const response = await fetch(new URL('/api/auth/login', String(url)), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  if (!response.ok) throw new Error(`Umami answered ${response.status}`)
  const { token } = await response.json() as { token: string }
  return { session: token, seconds: 60 * 60 }
}
```

A login that failed is not tried again for 30 seconds, unless the connection is changed.

### Bring the data you had

If your app saved its screens and devices in its own way before, export `byosImport` from a `server/utils/import.ts` of your own. It hands that data over in the format of this server:

```ts
import type { Config, StoredDevices } from '#byos'

export const byosImport = defineByosImport({
  id: 'my-app-1',
  async read(storage) {
    const old = await storage.getItem<{ clocks: string[], devices: StoredDevices }>('my-app.json')
    // no such file: there is nothing to import, and the server starts empty
    if (old === null) return null
    // an empty or damaged file is answered as a text, without an error
    if (!Array.isArray(old.clocks)) throw new Error('my-app.json has no list of clocks')

    const screens = old.clocks.map((timeZone, index) => ({
      id: `clock${index}`,
      type: 'clock',
      name: timeZone,
      settings: { timeZone, hour12: false, locale: 'en-GB' },
    }))
    const items = screens.map(({ id }, index) => ({ id: `item${index}`, ref: `screen:${id}` as const, minutes: null }))
    const config: Config = {
      revision: 0,
      minutes: 15,
      screens,
      mashups: [],
      playlists: [{ id: 'main', name: 'Main', items }],
      defaultPlaylist: 'main',
      // one of a type of your `app.config.ts`, for the screens that have its id as their setting
      connections: [
        { id: 'home', type: 'umami', name: 'Home', revision: 0, settings: { url: 'http://umami.lan:3000', username: '', password: '' } },
      ],
    }
    return { config, devices: old.devices, warnings: ['The weather was not imported'] }
  },
})
```

It runs on the first use of a storage that has no `config.json`, and only once. `storage` is the one of `byosStorage()`: read from it, write nothing, and do not call `readStore` here, which waits for the import.

- `getItem` answers `null` for a file that is not there. For an empty one, or one with damaged JSON, it answers a text and does not throw: check what you got, and throw. An importer that returns `null` then starts the server empty, without a word.
- Everything is checked before anything is saved. A wrong entry stops the import, and the error names it. Only the last status of a device can be left out, with a warning.
- Each device needs its `apiKey`, the one it already has: it then goes on without being paired again.
- `stores` can hold other files, by the name `readStore` takes. A file of the same name is kept as `<name>.json.before-import`.
- It is refused when this server already had devices: `devices.json`, its `.bak` or a `.corrupt-<time>` copy of it holds some with a key, or one of these copies cannot be read. A copy your app made in another format is moved to `<its name>.before-import`, and put back when the import is skipped.
- The `revision` of a connection can be 0.
- `read` has 60 seconds.
- `warnings` are shown in the dashboard until you dismiss them.
- To refuse, throw an error. **Its message is shown in the dashboard and logged, so it must not contain a secret.** Throw a plain `Error` for that: any other kind, such as the `SyntaxError` of `JSON.parse`, can repeat your data, and is replaced by a fixed text.

When the import fails, nothing else is read or saved, and devices get an error until you run it again or skip it from the dashboard. It also runs again on the next start. To skip it is to start empty, for good: the old `devices.json` is kept as `devices.json.before-import`, and the files that `stores` had already replaced are put back. If it was refused because of a `devices.json.corrupt-<time>` copy and there is no `devices.json`, the devices stay blocked after that, until you press **Start over empty** in the dashboard.

### What your app can rely on

These are meant to stay as they are. Anything else can change with any update.

- **Types**, from `#byos`: `ByosConfig`, `ScreenType`, `ScreenField`, `ConnectionType`, `Connection`, `SavedConnection`, `ByosImportResult`, `Config`, `StoredDevices`.
- **Server utils**: `byosStorage`, `byosImport` and `defineByosImport`, `readStore`, `writeStore`, `changeStore`, `cachedSource`, `loadSource`, `fetchSource`, `withSession`, `SessionExpired`. `resolveByosItem` and `byosSecretFilter` are auto-imported too, but only for the `byos` screen.
- **Components** for your pages: `PageHeader`, `EmptyState`, `ConfirmModal`, and `AppMark` to replace. For your screens: `ScreenFrame` and `ScreenError`.
- **Composables**: `useByos` for its `state`, `refresh` and `saveConfig`, and `useCallFailed`, which gives a function for the errors of your own calls: it opens the login page when the login is over, and shows the message of the server otherwise.
- **The layout** `default`: the header with `title` and `nav` of `app.config.ts`, then your page. A page is only shown once `state` is loaded, and not while `config.json` is blocked or the import has failed.
- **The login**: every page and route is behind it, yours too, except those the devices call.

### Start and update

Start your build with `node --env-file-if-exists=.env ../byos_nuxt/start.mjs`, from the directory of your app. With Docker, copy `Dockerfile` and `compose.yaml`, and make both directories part of the build.

To update, pull this repository, run `pnpm install` in it, and build your app again.

## Notes

- **Keep it on your own network, or put it behind HTTPS.** The password of the dashboard travels as it is typed over plain HTTP.
- **A device gets its key once, while pairing is open.** One that has a key cannot get another until you remove it. A TRMNL identifies itself with its MAC address, which is not a secret: open pairing when you are about to set the device up, and accept it only when your TRMNL shows the waiting screen. If it does not, another one may have used its address: remove the one that waits, and pair yours again.
- **Removing a device takes its access back.** Its key is refused at once, and for good: it gets a new, random one if it is paired again.
- Wrong passwords lock an address out: 1 minute after 5 failures, then twice as long each time, up to an hour. After 100 failures in an hour from all addresses together, logins are answered one at a time, 5 seconds apart. Up to 6 wait, so 30 seconds at most, and the others are asked to try again. An address you logged in from since the server started does not wait in that line.
- A login lasts 30 days. Logging out removes it from the browser, but does not revoke a copy of the cookie: that one works until it expires, or until the password or `NUXT_APP_SECRET` changes.
- `NUXT_APP_SECRET` signs image URLs, which work for 5 minutes, and logins. The short id of a device comes from it too. Device keys do not: changing it logs everyone out, and keeps the devices paired.
- <a id="security"></a>The storage holds the keys of the devices, their API keys of trmnl.com, the passwords of your screens and connections and the addresses of your feeds, in plain text. On Linux and macOS, `pnpm start` and the Docker image keep the files they create readable by the server's user only. Starting `.output/server/index.mjs` yourself does not, and neither does `pnpm dev`. Back them up accordingly.

## Where things are

- `screens/*.vue`: one file per screen. `byos.vue` draws what the dashboard saved (a configured screen or a mashup), `welcome.vue` is shown while a playlist is empty, or a device waits to be accepted.
- `shared/screens.ts`: the form of each built-in screen. `app/app.config.ts` adds to them.
- `modules/byos.ts`: lists the screens of the build, and loads the tools of `pnpm dev`.
- `server/api/setup.get.ts`, `display.get.ts`, `log.post.ts`: what the TRMNL firmware calls.
- `server/api/admin/`: what the dashboard calls, behind the login.
- `server/utils/index.ts`: the server utils that are auto-imported.
- `server/utils/storage.ts`, `import.ts`: the two files an app that extends this one can replace, see [Storage](#storage) and [Bring the data you had](#bring-the-data-you-had).
- `server/utils/byos/`: the saved files, the config, devices, passwords and previews.
- `server/utils/importing/`: runs and checks the import of existing data.
- `server/utils/auth/`: the login, and its limit on wrong passwords.
- `server/utils/sources/`: what the screens read (weather, feeds), its cache, and the logins to connections.
- `app/`: the dashboard, made with [Nuxt UI](https://ui.nuxt.com). Pages hold the data and the calls, `app/components/` the markup.
- `stories/`, `.storybook/`: the design system.

## Design system

The components of the dashboard, and the frame the built-in screens share, are documented in [Storybook](https://storybook.js.org) with [`@nuxtjs/storybook`](https://storybook.nuxtjs.org). A component gets its stories in `stories/` before a page uses it.

```bash
pnpm storybook         # http://localhost:6006
pnpm build-storybook   # static build in storybook-static/
```

`pnpm dev` also serves it at `/_storybook`.

- `stories/Introduction.mdx`: what the design system holds, and its rules.
- `stories/dashboard/`: the components of `app/components/` pages are composed of.
- `stories/screens/`: the frame and error state of the e-ink screens, in each area a mashup gives them. A story shows the browser's layout, not the e-ink image.
- `stories/pages/`: the login page, with the answers it can get from the server.

## Development

```bash
pnpm install
echo "NUXT_ADMIN_PASSWORD=choose-a-password" > .env
pnpm dev          # dashboard and device endpoints on http://localhost:3000, for this machine only
pnpm dev:lan      # the same on your network, for a real TRMNL
pnpm test         # unit tests
pnpm typecheck
```

`pnpm dev:lan` also exposes the dev server and its tools to your network: use it on one you trust, while you need it.

In dev, the Nuxt DevTools have a tab for [`@nuxt/hints`](https://github.com/nuxt/hints) (performance, hydration, HTML validity) and one for [`@nuxt/a11y`](https://github.com/nuxt/a11y) (accessibility). They also report in the browser console. A production build contains neither.

## License

[MIT](./LICENSE)
