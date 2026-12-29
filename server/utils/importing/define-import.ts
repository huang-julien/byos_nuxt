import type { Storage } from 'unstorage'
import type { ByosImportResult } from '#byos'

interface ByosImport {
  id: string
  read: (storage: Storage) => Promise<ByosImportResult | null>
}

/**
 * Types the `byosImport` that a `server/utils/import.ts` exports. It runs once, on the first use of an empty storage.
 * `read` answers `null` when there is no data. The message of an error it throws is shown, so it must hold no secret.
 */
export const defineByosImport = (source: ByosImport): ByosImport => source
