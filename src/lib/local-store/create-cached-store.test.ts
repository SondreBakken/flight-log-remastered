import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCachedStore, type CachedStoreConfig } from './create-cached-store'

const KEY = 'k'

const config: CachedStoreConfig<number[]> = {
  storageKey: KEY,
  empty: [],
  parse: (raw) => {
    try {
      const parsed: unknown = JSON.parse(raw)
      return Array.isArray(parsed) ? { ok: true, value: parsed as number[] } : { ok: false }
    } catch {
      return { ok: false }
    }
  },
  serialize: (value) => JSON.stringify(value),
  equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  maxRawLength: 1000,
  describeOversized: (value, limit) => `${value.length} items exceed ${limit}`,
}

function hydratedStoreHolding(raw: string) {
  window.localStorage.setItem(KEY, raw)
  const store = createCachedStore(config)
  store.current()
  return store
}

// jsdom fires no storage event for same-window writes, so another tab's write is simulated.
function dispatchStorageEvent(key: string | null): void {
  window.dispatchEvent(new StorageEvent('storage', { key }))
}

describe('createCachedStore cross-tab storage events', () => {
  beforeEach(() => window.localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('clear event resets to empty', () => {
    const store = hydratedStoreHolding('[1]')
    window.localStorage.clear()
    dispatchStorageEvent(null)
    expect(store.current()).toEqual([])
    store.commit([2])
    expect(window.localStorage.getItem(KEY)).toBe('[2]')
  })

  it('removeItem event resets to empty', () => {
    const store = hydratedStoreHolding('[1]')
    window.localStorage.removeItem(KEY)
    dispatchStorageEvent(KEY)
    expect(store.current()).toEqual([])
    store.commit([2])
    expect(window.localStorage.getItem(KEY)).toBe('[2]')
  })

  it('corrupt payload keeps last good', () => {
    const store = hydratedStoreHolding('[1]')
    window.localStorage.setItem(KEY, 'not json')
    dispatchStorageEvent(KEY)
    expect(store.current()).toEqual([1])
  })

  it('throwing getItem keeps last good', () => {
    const store = hydratedStoreHolding('[1]')
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage disabled')
    })
    dispatchStorageEvent(KEY)
    expect(getItem).toHaveBeenCalled()
    expect(store.current()).toEqual([1])
  })
})
