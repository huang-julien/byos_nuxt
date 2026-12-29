import { defineHandler } from 'nuxt/server'
import { retryImport } from '../../../utils/importing/importing'

/** Runs a failed import again, and answers how it went: it can fail again. */
export default defineHandler(() => retryImport())
