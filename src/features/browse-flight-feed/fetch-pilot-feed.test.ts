import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Pilot } from '@/lib/flightlog/types'
import { fetchPilotFeed } from './fetch-pilot-feed'

const PILOT_ID = 42
const PILOT: Pilot = { userId: PILOT_ID, name: 'Test Pilot', country: 'NO', club: null }

function stubFetchResolving(response: Response): void {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchPilotFeed', () => {
  describe('non-ok response with a non-JSON body', () => {
    it.each([
      ['an HTML proxy page', () => new Response('<html>Bad Gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } }), 502],
      ['a plain-text body', () => new Response('Service Unavailable', { status: 503 }), 503],
      ['an empty body', () => new Response(null, { status: 504 }), 504],
    ])('keeps the HTTP status for %s', async (_label, makeResponse, status) => {
      stubFetchResolving(makeResponse())

      expect(await fetchPilotFeed(PILOT_ID)).toEqual({
        status: 'error',
        pilotId: PILOT_ID,
        message: `flightlog.org returned ${status}`,
      })
    })
  })

  describe('non-ok response with a JSON error body', () => {
    it.each([
      [502, 'could not load recent flights for pilot 42'],
      [400, 'invalid pilot id: abc'],
    ])('shows the server text for a %i', async (status, error) => {
      stubFetchResolving(jsonResponse({ error }, status))

      expect(await fetchPilotFeed(PILOT_ID)).toEqual({ status: 'error', pilotId: PILOT_ID, message: error })
    })
  })

  describe('success and browser-failure paths', () => {
    it('resolves a valid 200 to a success result', async () => {
      stubFetchResolving(jsonResponse({ pilot: PILOT, flights: [], trackedTrips: [], resolvedTrackYears: [2026, 2025] }, 200))

      expect(await fetchPilotFeed(PILOT_ID)).toEqual({
        status: 'success',
        pilotId: PILOT_ID,
        pilot: PILOT,
        flights: [],
        trackedTrips: [],
        resolvedTrackYears: [2026, 2025],
      })
    })

    it('treats a body without resolvedTrackYears (cached before the field existed) as a success with no resolved years', async () => {
      stubFetchResolving(jsonResponse({ pilot: PILOT, flights: [], trackedTrips: [] }, 200))

      expect(await fetchPilotFeed(PILOT_ID)).toEqual({
        status: 'success',
        pilotId: PILOT_ID,
        pilot: PILOT,
        flights: [],
        trackedTrips: [],
        resolvedTrackYears: [],
      })
    })

    it('treats the legacy trackedTripIds body without resolvedTrackYears as a success with no resolved years', async () => {
      stubFetchResolving(jsonResponse({ pilot: PILOT, flights: [], trackedTripIds: [7] }, 200))

      expect(await fetchPilotFeed(PILOT_ID)).toEqual({
        status: 'success',
        pilotId: PILOT_ID,
        pilot: PILOT,
        flights: [],
        trackedTrips: [{ tripId: 7, updatedAt: '' }],
        resolvedTrackYears: [],
      })
    })

    it.each([
      ['null', null],
      ['a string', '2026'],
      ['an array with a non-number', [2026, 'x']],
    ])('reports resolvedTrackYears as %s as malformed', async (_label, resolvedTrackYears) => {
      stubFetchResolving(jsonResponse({ pilot: PILOT, flights: [], trackedTrips: [], resolvedTrackYears }, 200))

      expect(await fetchPilotFeed(PILOT_ID)).toEqual({
        status: 'error',
        pilotId: PILOT_ID,
        message: 'pilot 42: malformed response',
      })
    })

    it('reports a 200 with an unrecognised shape as malformed', async () => {
      stubFetchResolving(jsonResponse({ nonsense: true }, 200))

      expect(await fetchPilotFeed(PILOT_ID)).toEqual({
        status: 'error',
        pilotId: PILOT_ID,
        message: 'pilot 42: malformed response',
      })
    })

    it('reports a 200 with a non-JSON body as a failed request', async () => {
      stubFetchResolving(new Response('<html>ok</html>', { status: 200 }))

      expect(await fetchPilotFeed(PILOT_ID)).toEqual({
        status: 'error',
        pilotId: PILOT_ID,
        message: 'pilot 42: request failed',
      })
    })

    it('reports a fetch timeout', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('x', 'TimeoutError')))

      expect(await fetchPilotFeed(PILOT_ID)).toEqual({
        status: 'error',
        pilotId: PILOT_ID,
        message: 'pilot 42: timed out waiting for a response',
      })
    })
  })
})
