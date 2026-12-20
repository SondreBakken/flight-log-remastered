import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockGetCurrentUserId = vi.fn()
const mockFollowPilot = vi.fn()
const mockUnfollowPilot = vi.fn()
const mockFollowTakeoff = vi.fn()
const mockUnfollowTakeoff = vi.fn()
const mockGetPilotLogbook = vi.fn()
const mockGetTakeoffDetail = vi.fn()
const mockRefresh = vi.fn()

vi.mock('next/cache', () => ({
  refresh: () => mockRefresh(),
}))

vi.mock('@/lib/flightlog/flights', () => ({
  getPilotLogbook: (...args: unknown[]) => mockGetPilotLogbook(...args),
}))

vi.mock('@/lib/flightlog/takeoff-detail', () => ({
  getTakeoffDetail: (...args: unknown[]) => mockGetTakeoffDetail(...args),
}))

vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUserId: () => mockGetCurrentUserId(),
}))

vi.mock('@/lib/db/client', () => ({
  getDb: () => ({}),
}))

vi.mock('@/lib/follows/follow-pilot', () => ({
  followPilot: (...args: unknown[]) => mockFollowPilot(...args),
}))

vi.mock('@/lib/follows/unfollow-pilot', () => ({
  unfollowPilot: (...args: unknown[]) => mockUnfollowPilot(...args),
}))

vi.mock('@/lib/follows/follow-takeoff', () => ({
  followTakeoff: (...args: unknown[]) => mockFollowTakeoff(...args),
}))

vi.mock('@/lib/follows/unfollow-takeoff', () => ({
  unfollowTakeoff: (...args: unknown[]) => mockUnfollowTakeoff(...args),
}))

import { NAME_LOOKUP_TIMEOUT_MS } from './lookup-follow-name'
import type { PilotId, TakeoffRef } from '@/lib/flightlog/types'
import { followPilotAction, followTakeoffAction, unfollowPilotAction, unfollowTakeoffAction } from './actions'

beforeEach(() => {
  mockRefresh.mockReset()
  mockGetPilotLogbook.mockResolvedValue({ pilot: { name: 'Ada Pilot' }, flights: [] })
  mockGetTakeoffDetail.mockResolvedValue({ name: 'Hamar' })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  mockGetPilotLogbook.mockReset()
  mockGetTakeoffDetail.mockReset()
})

describe('followPilotAction', () => {
  it('rejects with a sign-in prompt, never reaching followPilot, when there is no session', async () => {
    mockGetCurrentUserId.mockResolvedValue(null)

    const result = await followPilotAction(900024)

    expect(result).toEqual({ status: 'error', message: 'Sign in to follow pilots.' })
    expect(mockFollowPilot).not.toHaveBeenCalled()
  })

  it('passes the authenticated userId and the given pilotId to followPilot — never a client-supplied identity', async () => {
    mockGetCurrentUserId.mockResolvedValue('user-abc')
    mockFollowPilot.mockResolvedValue({ kind: 'followed' })

    await followPilotAction(900024)

    expect(mockFollowPilot).toHaveBeenCalledWith(expect.anything(), {
      userId: 'user-abc',
      pilotId: 900024,
      name: 'Ada Pilot',
    })
  })

  it('reports success when followPilot succeeds', async () => {
    mockGetCurrentUserId.mockResolvedValue('user-abc')
    mockFollowPilot.mockResolvedValue({ kind: 'followed' })

    const result = await followPilotAction(900024)

    expect(result).toEqual({ status: 'success' })
  })

  it('surfaces a generic error when followPilot hits a db error', async () => {
    mockGetCurrentUserId.mockResolvedValue('user-abc')
    mockFollowPilot.mockResolvedValue({ kind: 'db-error', message: 'raw db detail' })

    const result = await followPilotAction(900024)

    expect(result).toEqual({ status: 'error', message: 'Something went wrong following this pilot. Try again.' })
  })

  it('takes the stored name from the flightlog lookup for the id, never from the caller', async () => {
    mockGetCurrentUserId.mockResolvedValue('user-abc')
    mockFollowPilot.mockResolvedValue({ kind: 'followed' })

    await followPilotAction(900024)

    expect(mockGetPilotLogbook).toHaveBeenCalledWith(900024)
    expect(followPilotAction.length).toBe(1)
  })

  describe('when the name lookup fails', () => {
    beforeEach(() => {
      mockGetCurrentUserId.mockResolvedValue('user-abc')
      mockFollowPilot.mockResolvedValue({ kind: 'followed' })
    })

    it('still follows with a null name when the lookup throws', async () => {
      mockGetPilotLogbook.mockRejectedValue(new Error('flightlog.org down'))

      expect(await followPilotAction(900024)).toEqual({ status: 'success' })
      expect(mockFollowPilot).toHaveBeenCalledWith(expect.anything(), { userId: 'user-abc', pilotId: 900024, name: null })
    })

    it('stores a null name when the pilot page degrades to the synthetic fallback profile', async () => {
      mockGetPilotLogbook.mockResolvedValue({
        pilot: { name: 'Pilot 900024', country: null, club: null },
        flights: [],
      })

      expect(await followPilotAction(900024)).toEqual({ status: 'success' })
      expect(mockFollowPilot).toHaveBeenCalledWith(expect.anything(), { userId: 'user-abc', pilotId: 900024, name: null })
    })

    it('still follows with a null name when the lookup outlasts the timeout', async () => {
      vi.useFakeTimers()
      mockGetPilotLogbook.mockReturnValue(new Promise(() => {}))

      const pending = followPilotAction(900024)
      await vi.advanceTimersByTimeAsync(NAME_LOOKUP_TIMEOUT_MS)

      expect(await pending).toEqual({ status: 'success' })
      expect(mockFollowPilot).toHaveBeenCalledWith(expect.anything(), { userId: 'user-abc', pilotId: 900024, name: null })
    })

    it('keeps the db error result rather than masking it', async () => {
      mockGetPilotLogbook.mockRejectedValue(new Error('flightlog.org down'))
      mockFollowPilot.mockResolvedValue({ kind: 'db-error', message: 'raw db detail' })

      expect(await followPilotAction(900024)).toEqual({
        status: 'error',
        message: 'Something went wrong following this pilot. Try again.',
      })
    })
  })
})

describe('unfollowPilotAction', () => {
  it('rejects with a sign-in prompt, never reaching unfollowPilot, when there is no session', async () => {
    mockGetCurrentUserId.mockResolvedValue(null)

    const result = await unfollowPilotAction(900024)

    expect(result).toEqual({ status: 'error', message: 'Sign in to follow pilots.' })
    expect(mockUnfollowPilot).not.toHaveBeenCalled()
  })

  it('passes the authenticated userId and the given pilotId to unfollowPilot — never a client-supplied identity', async () => {
    mockGetCurrentUserId.mockResolvedValue('user-abc')
    mockUnfollowPilot.mockResolvedValue({ kind: 'unfollowed' })

    await unfollowPilotAction(900024)

    expect(mockUnfollowPilot).toHaveBeenCalledWith(expect.anything(), { userId: 'user-abc', pilotId: 900024 })
  })

  it('reports success when unfollowPilot succeeds', async () => {
    mockGetCurrentUserId.mockResolvedValue('user-abc')
    mockUnfollowPilot.mockResolvedValue({ kind: 'unfollowed' })

    const result = await unfollowPilotAction(900024)

    expect(result).toEqual({ status: 'success' })
  })

  it('surfaces a generic error when unfollowPilot hits a db error', async () => {
    mockGetCurrentUserId.mockResolvedValue('user-abc')
    mockUnfollowPilot.mockResolvedValue({ kind: 'db-error', message: 'raw db detail' })

    const result = await unfollowPilotAction(900024)

    expect(result).toEqual({ status: 'error', message: 'Something went wrong unfollowing this pilot. Try again.' })
  })

})

const TAKEOFF = { countryId: 160, takeoffId: 133 }

describe('followTakeoffAction name lookup', () => {
  beforeEach(() => {
    mockGetCurrentUserId.mockResolvedValue('user-abc')
    mockFollowTakeoff.mockResolvedValue({ kind: 'followed' })
  })

  const storedNull = { userId: 'user-abc', countryId: 160, takeoffId: 133, name: null }

  it('stores the looked-up name for the takeoff ref', async () => {
    expect(await followTakeoffAction(TAKEOFF)).toEqual({ status: 'success' })
    expect(mockGetTakeoffDetail).toHaveBeenCalledWith(160, 133)
    expect(mockFollowTakeoff).toHaveBeenCalledWith(expect.anything(), { ...storedNull, name: 'Hamar' })
  })

  it('still follows with a null name when the lookup throws', async () => {
    mockGetTakeoffDetail.mockRejectedValue(new Error('flightlog.org down'))

    expect(await followTakeoffAction(TAKEOFF)).toEqual({ status: 'success' })
    expect(mockFollowTakeoff).toHaveBeenCalledWith(expect.anything(), storedNull)
  })

  it('still follows with a null name when flightlog has no such takeoff', async () => {
    mockGetTakeoffDetail.mockResolvedValue(null)

    expect(await followTakeoffAction(TAKEOFF)).toEqual({ status: 'success' })
    expect(mockFollowTakeoff).toHaveBeenCalledWith(expect.anything(), storedNull)
  })

  it('still follows with a null name when the lookup outlasts the timeout', async () => {
    vi.useFakeTimers()
    mockGetTakeoffDetail.mockReturnValue(new Promise(() => {}))

    const pending = followTakeoffAction(TAKEOFF)
    await vi.advanceTimersByTimeAsync(NAME_LOOKUP_TIMEOUT_MS)

    expect(await pending).toEqual({ status: 'success' })
    expect(mockFollowTakeoff).toHaveBeenCalledWith(expect.anything(), storedNull)
  })
})

describe.each([
  ['followTakeoffAction', followTakeoffAction, mockFollowTakeoff, { kind: 'followed' }, 'following'],
  ['unfollowTakeoffAction', unfollowTakeoffAction, mockUnfollowTakeoff, { kind: 'unfollowed' }, 'unfollowing'],
])('%s', (_name, action, mockLib, okResult, verb) => {
  it('rejects with a sign-in prompt and writes nothing when there is no session', async () => {
    mockGetCurrentUserId.mockResolvedValue(null)
    mockLib.mockClear()

    expect(await action(TAKEOFF)).toEqual({ status: 'error', message: 'Sign in to follow takeoffs.' })
    expect(mockLib).not.toHaveBeenCalled()
  })

  it('passes the authenticated userId and the takeoff ref to the lib, never a client-supplied identity', async () => {
    mockGetCurrentUserId.mockResolvedValue('user-abc')
    mockLib.mockResolvedValue(okResult)

    expect(await action(TAKEOFF)).toEqual({ status: 'success' })
    expect(mockLib).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ userId: 'user-abc', countryId: 160, takeoffId: 133 }))
  })

  it('surfaces a generic error on a db error', async () => {
    mockGetCurrentUserId.mockResolvedValue('user-abc')
    mockLib.mockResolvedValue({ kind: 'db-error', message: 'raw db detail' })

    expect(await action(TAKEOFF)).toEqual({
      status: 'error',
      message: `Something went wrong ${verb} this takeoff. Try again.`,
    })
  })
})

describe.each([
  ['followPilotAction', () => followPilotAction(900024), mockFollowPilot, { kind: 'followed' }],
  ['unfollowPilotAction', () => unfollowPilotAction(900024), mockUnfollowPilot, { kind: 'unfollowed' }],
  ['followTakeoffAction', () => followTakeoffAction(TAKEOFF), mockFollowTakeoff, { kind: 'followed' }],
  ['unfollowTakeoffAction', () => unfollowTakeoffAction(TAKEOFF), mockUnfollowTakeoff, { kind: 'unfollowed' }],
])('%s refreshes the current page', (_name, call, mockLib, okResult) => {
  it('calls refresh() once, after the write, on success', async () => {
    mockGetCurrentUserId.mockResolvedValue('user-abc')
    mockLib.mockImplementation(async () => {
      expect(mockRefresh).not.toHaveBeenCalled()
      return okResult
    })

    expect(await call()).toEqual({ status: 'success' })

    expect(mockLib).toHaveBeenCalled()
    expect(mockRefresh).toHaveBeenCalledTimes(1)
  })

  it('never calls refresh() when signed out', async () => {
    mockGetCurrentUserId.mockResolvedValue(null)

    expect((await call()).status).toBe('error')

    expect(mockRefresh).not.toHaveBeenCalled()
  })

  it('never calls refresh() on a db error', async () => {
    mockGetCurrentUserId.mockResolvedValue('user-abc')
    mockLib.mockResolvedValue({ kind: 'db-error', message: 'raw db detail' })

    expect((await call()).status).toBe('error')

    expect(mockRefresh).not.toHaveBeenCalled()
  })
})

const INVALID_PILOT_IDS = [-5, 0, 1.5, NaN, '900024', null, 2 ** 53]
const INVALID_TAKEOFF_REFS = [
  { countryId: -1, takeoffId: 0 },
  { countryId: 160, takeoffId: 0 },
  { countryId: 0, takeoffId: 133 },
  { countryId: '1&a=99', takeoffId: 1 },
  { countryId: 160, takeoffId: 1.5 },
  { countryId: 160 },
  null,
  '160:133',
]

describe.each([
  ['followPilotAction', followPilotAction, mockFollowPilot],
  ['unfollowPilotAction', unfollowPilotAction, mockUnfollowPilot],
])('%s id validation', (_name, action, mockLib) => {
  it.each(INVALID_PILOT_IDS)('rejects pilot id %j before any lookup or write', async (id) => {
    mockGetCurrentUserId.mockResolvedValue('user-abc')

    expect(await action(id as unknown as PilotId)).toEqual({ status: 'error', message: 'That pilot id is not valid.' })
    expect(mockGetPilotLogbook).not.toHaveBeenCalled()
    expect(mockLib).not.toHaveBeenCalled()
    expect(mockRefresh).not.toHaveBeenCalled()
  })

  it('checks the session before the id', async () => {
    mockGetCurrentUserId.mockResolvedValue(null)

    expect(await action(-5 as PilotId)).toEqual({ status: 'error', message: 'Sign in to follow pilots.' })
  })
})

describe.each([
  ['followTakeoffAction', followTakeoffAction, mockFollowTakeoff],
  ['unfollowTakeoffAction', unfollowTakeoffAction, mockUnfollowTakeoff],
])('%s ref validation', (_name, action, mockLib) => {
  it.each(INVALID_TAKEOFF_REFS)('rejects takeoff ref %j before any lookup or write', async (ref) => {
    mockGetCurrentUserId.mockResolvedValue('user-abc')

    expect(await action(ref as unknown as TakeoffRef)).toEqual({ status: 'error', message: 'That takeoff is not valid.' })
    expect(mockGetTakeoffDetail).not.toHaveBeenCalled()
    expect(mockLib).not.toHaveBeenCalled()
    expect(mockRefresh).not.toHaveBeenCalled()
  })

  it('checks the session before the ref', async () => {
    mockGetCurrentUserId.mockResolvedValue(null)

    expect(await action(null as unknown as TakeoffRef)).toEqual({ status: 'error', message: 'Sign in to follow takeoffs.' })
  })
})

describe('smallest valid ids', () => {
  it('follows pilot 1 and takeoff 1:1', async () => {
    mockGetCurrentUserId.mockResolvedValue('user-abc')
    mockFollowPilot.mockResolvedValue({ kind: 'followed' })
    mockFollowTakeoff.mockResolvedValue({ kind: 'followed' })

    expect(await followPilotAction(1)).toEqual({ status: 'success' })
    expect(await followTakeoffAction({ countryId: 1, takeoffId: 1 })).toEqual({ status: 'success' })
  })
})
