import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/flightlog/flights', () => ({ getPilotLogbook: vi.fn() }))
vi.mock('@/lib/flightlog/tracks', () => ({ getTrackedTripEntries: vi.fn() }))

import { getPilotLogbook } from '@/lib/flightlog/flights'
import { getTrackedTripEntries } from '@/lib/flightlog/tracks'
import type { Flight, Pilot } from '@/lib/flightlog/types'
import { GET } from './route'
import { parseRecentFlightsSuccessBody } from './contract'

const mockedGetPilotLogbook = vi.mocked(getPilotLogbook)
const mockedGetTrackedTripEntries = vi.mocked(getTrackedTripEntries)

const PILOT_ID = 900024
const PILOT: Pilot = { userId: PILOT_ID, name: 'Test Pilot', country: null, club: null }

function flight(tripId: number, date: string): Flight {
  return {
    tripId,
    userId: PILOT_ID,
    date,
    country: null,
    takeoff: null,
    takeoffRef: null,
    glider: null,
    duration: '1:00',
    flightCount: 1,
    distanceKm: 10,
    openDistanceKm: null,
    note: null,
  }
}

function call(userId: string) {
  return GET(new Request('http://localhost/x'), { params: Promise.resolve({ userId }) })
}

beforeEach(() => {
  mockedGetPilotLogbook.mockReset()
  mockedGetTrackedTripEntries.mockReset()
})

describe('GET recent-flights for a pilot', () => {
  it('returns the years it resolved tracks for, which are the years passed to getTrackedTripEntries', async () => {
    mockedGetPilotLogbook.mockResolvedValue({
      pilot: PILOT,
      flights: [flight(1, '2026-05-01'), flight(2, '2025-05-01'), flight(3, '2024-05-01')],
    })
    mockedGetTrackedTripEntries.mockResolvedValue([])

    const response = await call(String(PILOT_ID))
    const body = parseRecentFlightsSuccessBody(await response.json())

    expect(response.status).toBe(200)
    expect(mockedGetTrackedTripEntries).toHaveBeenCalledWith(PILOT_ID, [2026, 2025])
    expect(body?.resolvedTrackYears).toEqual([2026, 2025])
  })

  it.each([
    ['no flights', []],
    ['flights in 2026 and 2025', [flight(1, '2026-05-01'), flight(2, '2025-05-01')]],
  ])('answers 404 no-store for a fallback pilot with %s, without resolving tracks', async (_label, flights) => {
    mockedGetPilotLogbook.mockResolvedValue({
      pilot: { userId: PILOT_ID, name: `Pilot ${PILOT_ID}`, country: null, club: null },
      flights,
    })

    const response = await call(String(PILOT_ID))

    expect(response.status).toBe(404)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ error: `flightlog.org has no readable profile for pilot ${PILOT_ID}` })
    expect(mockedGetTrackedTripEntries).not.toHaveBeenCalled()
  })
})
