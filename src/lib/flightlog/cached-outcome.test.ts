import { describe, expect, it, vi } from 'vitest'
import { notFound } from 'next/navigation'

vi.mock('next/cache', () => ({ cacheLife: vi.fn() }))

import { cacheLife } from 'next/cache'
import { settleForCache, unwrapOutcome } from './cached-outcome'

const mockedCacheLife = vi.mocked(cacheLife)

describe('settleForCache', () => {
  it('returns the value and caches it for days', async () => {
    mockedCacheLife.mockClear()

    expect(await settleForCache(async () => 42)).toEqual({ ok: true, value: 42 })
    expect(mockedCacheLife).toHaveBeenCalledTimes(1)
    expect(mockedCacheLife).toHaveBeenCalledWith('days')
  })

  it('returns a failure as a value and caches it for seconds only', async () => {
    mockedCacheLife.mockClear()
    const error = new Error('down')

    expect(await settleForCache(async () => Promise.reject(error))).toEqual({ ok: false, error })
    expect(mockedCacheLife).toHaveBeenCalledTimes(1)
    expect(mockedCacheLife).toHaveBeenCalledWith('seconds')
  })

  it('lets a Next control-flow error through instead of caching it as a failure', async () => {
    mockedCacheLife.mockClear()
    const signal = (() => {
      try {
        notFound()
      } catch (error) {
        return error
      }
    })()

    await expect(settleForCache(async () => Promise.reject(signal))).rejects.toBe(signal)
    expect(mockedCacheLife).not.toHaveBeenCalled()
  })
})

describe('unwrapOutcome', () => {
  it('returns the value of a success', () => {
    expect(unwrapOutcome({ ok: true, value: 'x' })).toBe('x')
  })

  it('throws the original error of a failure', () => {
    const error = new Error('down')

    expect(() => unwrapOutcome({ ok: false, error })).toThrow(error)
  })
})
