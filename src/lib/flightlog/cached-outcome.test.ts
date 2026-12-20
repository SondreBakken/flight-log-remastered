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
    const error = new RangeError('down')
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(await settleForCache(async () => Promise.reject(error))).toEqual({
      ok: false,
      name: 'RangeError',
      message: 'down',
    })
    expect(logged).toHaveBeenCalledWith('flightlog.org fetch failed', error)
    logged.mockRestore()
    expect(mockedCacheLife).toHaveBeenCalledTimes(1)
    expect(mockedCacheLife).toHaveBeenCalledWith('seconds')
  })

  it('wraps a thrown non-Error value so the failure still has a name and message', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(await settleForCache(async () => Promise.reject('boom'))).toEqual({
      ok: false,
      name: 'Error',
      message: 'boom',
    })
    logged.mockRestore()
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

  it('throws an Error rebuilt from the serialisable failure, keeping its name and message', () => {
    const thrown = (() => {
      try {
        unwrapOutcome({ ok: false, name: 'RequestGateTimeoutError', message: 'timed out' })
      } catch (error) {
        return error
      }
    })()

    expect(thrown).toBeInstanceOf(Error)
    expect(thrown).toMatchObject({ name: 'RequestGateTimeoutError', message: 'timed out' })
  })
})
