import { createStorage } from 'unstorage'
import type { Driver } from 'unstorage'
import memory from 'unstorage/drivers/memory'

let storage = createStorage()

export function mountByos(driver: Driver = memory()) {
  storage = createStorage({ driver })
  return storage
}

Object.assign(globalThis, { byosStorage: () => storage, byosImport: { id: 'none', read: async () => null } })

export function slowDriver(calls: string[] = []): Driver {
  const driver = memory()
  const late = <Args extends unknown[], R>(name: string, run: (...args: Args) => R) => async (...args: Args) => {
    calls.push(`${name} ${args[0] ?? ''}`.trim())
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
