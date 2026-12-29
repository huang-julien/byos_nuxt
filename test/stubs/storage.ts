import { createStorage } from 'unstorage'
import type { Driver } from 'unstorage'
import memory from 'unstorage/drivers/memory'

let storage = createStorage()

/** Gives the store another driver: a new, empty one in memory unless a test has its own. */
export function mountByos(driver: Driver = memory()) {
  storage = createStorage({ driver })
  return storage
}

// the server auto-imports them
Object.assign(globalThis, { byosStorage: () => storage, byosImport: { id: 'none', read: async () => null } })

/** A driver in memory that answers late, as one behind a network does. `calls` lists what it was asked. */
export function slowDriver(calls: string[] = []): Driver {
  const driver = memory()
  const late = <Args extends unknown[], R>(name: string, run: (...args: Args) => R) => async (...args: Args) => {
    calls.push(`${name} ${args[0] ?? ''}`.trim())
    // half of the way there, half of the way back
    await new Promise(resolve => setTimeout(resolve, 1))
    const answer = await run(...args)
    await new Promise(resolve => setTimeout(resolve, 1))
    return answer
  }
  return {
    ...driver,
    hasItem: late('has', driver.hasItem),
    getItem: late('get', driver.getItem),
    setItem: late('set', driver.setItem!),
    removeItem: late('remove', driver.removeItem!),
    getKeys: late('keys', driver.getKeys),
  }
}
