import { defineByosImport } from './importing/define-import'

/**
 * Nothing to import. An app that extends this one can have a `server/utils/import.ts` of its own:
 * see "Bring the data you had" in the README.
 */
export const byosImport = defineByosImport({ id: 'none', read: async () => null })
