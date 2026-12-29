import { h } from 'vue'
import { navigation } from '@storybook-vue/nuxt'
import { expect, waitFor } from 'storybook/test'
import type { userEvent as UserEvent, within } from 'storybook/test'
import preview from '../../.storybook/preview'
import Login from '../../app/pages/login.vue'
import LoginInApp from './LoginInApp.vue'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
// what `/api/login` answers in a story
const answer = (body: unknown, status = 200) => ({
  nuxt: {
    route: '/login',
    endpoints: {
      '/api/login': { method: 'POST' as const, handler: () => json(body, status) },
    },
  },
})

const meta = preview.meta({
  title: 'Pages/Login',
  component: Login,
  parameters: { layout: 'fullscreen', ...answer({ ok: true }) },
  render: () => () => h(LoginInApp),
})

// what a play function gets, as far as these stories use it
interface Play { canvas: ReturnType<typeof within>, userEvent: Pick<typeof UserEvent, 'type' | 'click'> }

async function submit({ canvas, userEvent }: Play, password: string) {
  await userEvent.type(canvas.getByLabelText(/password/i), password)
  await waitFor(() => expect(canvas.getByRole('button', { name: 'Log in' })).toBeEnabled())
  await userEvent.click(canvas.getByRole('button', { name: 'Log in' }))
}

export const Empty = meta.story()

export const RightPassword = meta.story({
  play: async (context) => {
    await submit(context, 'correct horse')
    // the story stays where it is: the dashboard it would load is reported
    await waitFor(() => expect(navigation).toHaveBeenCalled())
  },
})

export const WrongPassword = meta.story({
  parameters: answer({ message: 'Wrong password' }, 401),
  play: async (context) => {
    await submit(context, 'a guess')
    await expect(await context.canvas.findByText('Wrong password')).toBeVisible()
  },
})

export const LockedOut = meta.story({
  parameters: answer({ message: 'Too many wrong passwords. Try again in 1 minute.' }, 429),
  play: async (context) => {
    await submit(context, 'a guess')
    await expect(await context.canvas.findByText('Too many wrong passwords. Try again in 1 minute.')).toBeVisible()
  },
})
