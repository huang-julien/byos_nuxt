import type { Storage } from 'unstorage'
import type { ByosImportResult } from '#byos'

interface ByosImport {
  /** Kept with the note that the import was done. */
  id: string
  /**
   * Reads the data the app had before, from the storage of `byosStorage()` or anywhere else, and writes nothing.
   * It answers `null` when there is none, and throws to refuse: the dashboard shows the message, so it holds no secret.
   */
  read: (storage: Storage) => Promise<ByosImportResult | null>
}

/**
 * Types the `byosImport` that a `server/utils/import.ts` exports. It runs once, on the first use of an empty storage.
 */
export const defineByosImport = (source: ByosImport): ByosImport => source
