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

It is listed under **Screens** after a new build (`pnpm build`, or `docker compose up -d --build`), or a restart of `pnpm dev`. To give it settings, describe its form in `shared/screens.ts`. Each field reaches the screen as a prop:

```ts
hello: {
  label: 'Hello',
  description: 'Greets someone.',
  icon: 'i-lucide-hand',
  fields: [{ key: 'name', label: 'Name', type: 'text', default: 'world' }],
},
```

A screen whose file is gone from the build is kept with its settings, and marked "not in this build". Devices skip it until the file is back.

In dev (`pnpm dev`), `/__trmnl__/hello.png` previews a screen while you write it. See the [nuxt-trmnl documentation](https://huang-julien.github.io/nuxt-trmnl/screens/create) for what a screen can use.

## Notes

- **Keep it on your own network, or put it behind HTTPS.** The password of the dashboard travels as it is typed over plain HTTP.
- **A device gets its key once, while pairing is open.** One that has a key cannot get another until you remove it. A TRMNL identifies itself with its MAC address, which is not a secret: open pairing when you are about to set the device up, and accept it only when your TRMNL shows the waiting screen. If it does not, another one may have used its address: remove the one that waits, and pair yours again.
- **Removing a device takes its access back.** Its key is refused at once, and for good: it gets a new, random one if it is paired again.
- Wrong passwords lock an address out: 1 minute after 5 failures, then twice as long each time, up to an hour. After 100 failures in an hour from all addresses together, logins are answered one at a time, 5 seconds apart. Up to 6 wait, so 30 seconds at most, and the others are asked to try again. An address you logged in from since the server started does not wait in that line.
- A login lasts 30 days. Logging out removes it from the browser, but does not revoke a copy of the cookie: that one works until it expires, or until the password or `NUXT_APP_SECRET` changes.
- `NUXT_APP_SECRET` signs image URLs, which work for 5 minutes, and logins. The short id of a device comes from it too. Device keys do not: changing it logs everyone out, and keeps the devices paired.
- The storage holds the keys of the devices, their API keys of trmnl.com and the addresses of your feeds, in plain text. On Linux and macOS, `pnpm start` and the Docker image keep the files they create readable by the server's user only. Starting `.output/server/index.mjs` yourself does not, and neither does `pnpm dev`. Back them up accordingly.

## Where things are

- `screens/*.vue`: one file per screen. `byos.vue` draws what the dashboard saved (a configured screen or a mashup), `welcome.vue` is shown while a playlist is empty, or a device waits to be accepted.
- `shared/screens.ts`: the form of each screen.
- `server/api/setup.get.ts`, `display.get.ts`, `log.post.ts`: what the TRMNL firmware calls.
- `server/api/admin/`: what the dashboard calls, behind the login.
- `server/utils/`: storage (small JSON values, see [Storage](#storage)), devices, playlists, and what the screens read (weather, feeds).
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
