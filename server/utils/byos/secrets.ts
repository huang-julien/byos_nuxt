import { ENV_CONNECTION } from '#byos'
import type { Connection, ScreenField } from '#byos'
import type { ResolvedScreen, ScreenProps } from './config'
import { connectionType, screenType } from './config'

/**
 * Takes the passwords of these screens, and of the connections they use, out of a text or an error. A screen that fails can have one in its message,
 * which is logged, and drawn on the device.
 */
export function byosSecretFilter(screens: ResolvedScreen[]) {
  const secrets = screens.flatMap(({ type, settings }) => passwordsOf(screenType(type)?.fields || [], settings))
    .flatMap(secret => [secret, encodeURIComponent(secret), JSON.stringify(secret).slice(1, -1)])
    // one can be a part of another
    .sort((a, b) => b.length - a.length)
  const inText = (text: string) => secrets.reduce((result, secret) => result.replaceAll(secret, '•••'), text)
  const cleaned = (error: unknown, seen: unknown[]): unknown => {
    if (!(error instanceof Error)) return new Error(inText(String(error)))
    const { status, statusCode } = error as { status?: number, statusCode?: number }
    const clean = new Error(inText(error.message), error.cause === undefined || seen.includes(error.cause) ? {} : { cause: cleaned(error.cause, [...seen, error.cause]) })
    clean.stack = inText(error.stack || '')
    const code = statusCode ?? status
    return code === undefined ? clean : Object.assign(clean, { statusCode: code })
  }
  const inError = (error: unknown): unknown => (secrets.length ? cleaned(error, [error]) : error)
  return { inText, inError }
}

function passwordsOf(fields: ScreenField[], settings: ScreenProps): string[] {
  return fields.flatMap((field) => {
    const value = settings[field.key]
    if (!value) return []
    if (field.type === 'password') return [String(value)]
    if (field.type !== 'connection') return []
    const { id, settings: { url: _url, ...others }, settings: all } = value as Connection
    // nothing says which keys of the environment are passwords
    return [...passwordsOf(connectionType(field.connection)?.fields || [], all), ...(id === ENV_CONNECTION ? textsIn(others) : [])]
  })
}

function textsIn(value: unknown): string[] {
  if (typeof value === 'string') return value ? [value] : []
  return value && typeof value === 'object' ? Object.values(value).flatMap(textsIn) : []
}
