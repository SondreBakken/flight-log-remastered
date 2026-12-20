// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactElement } from 'react'
import { renderToReadableStream } from 'react-dom/server'

const mockGetCurrentUserId = vi.fn()
const mockGetProfile = vi.fn()
const mockGetVerifiedPilotIds = vi.fn()
const mockGetFollowersForPilot = vi.fn()
const mockGetPilotLogbook = vi.fn()
const mockGetCommentsForTripIds = vi.fn()

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ cacheLife: () => {}, cacheTag: () => {} }))
vi.mock('@/lib/auth/current-user', () => ({ getCurrentUserId: () => mockGetCurrentUserId() }))
vi.mock('@/lib/db/client', () => ({ getDb: () => ({}) }))
vi.mock('@/lib/profiles/get-profile', () => ({
  getProfile: (...args: unknown[]) => mockGetProfile(...args),
}))
vi.mock('@/lib/profiles/get-verified-pilot-ids', () => ({
  getVerifiedPilotIds: (...args: unknown[]) => mockGetVerifiedPilotIds(...args),
}))
vi.mock('@/lib/follows/get-followers-for-pilot', () => ({
  getFollowersForPilot: (...args: unknown[]) => mockGetFollowersForPilot(...args),
}))
vi.mock('@/lib/flightlog/flights', () => ({
  getPilotLogbook: (...args: unknown[]) => mockGetPilotLogbook(...args),
}))
vi.mock('@/lib/comments/get-comments-for-trip-ids', () => ({
  getCommentsForTripIds: (...args: unknown[]) => mockGetCommentsForTripIds(...args),
}))

import AccountActivity from './index'

const PILOT_ID = 12677
const EMPTY_STATE = 'No comments on your flights yet.'

// Client error boundaries do not run in the server renderer, so a throwing section shows its
// Suspense skeleton here, never the boundary's fallback text. The tests assert on the empty-state
// line and on getCommentsForTripIds instead.
async function renderPageHtml(): Promise<string> {
  const stream = await renderToReadableStream((await AccountActivity()) as ReactElement, { onError: () => {} })
  await stream.allReady
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let html = ''
  for (;;) {
    const chunk = await reader.read()
    if (chunk.done) break
    html += decoder.decode(chunk.value)
  }
  return html
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mockGetCurrentUserId.mockResolvedValue('user-abc')
  mockGetProfile.mockResolvedValue({ displayName: null, flightlogPilotId: PILOT_ID })
  mockGetVerifiedPilotIds.mockResolvedValue(new Set())
  mockGetFollowersForPilot.mockResolvedValue([])
  mockGetCommentsForTripIds.mockResolvedValue([])
})

describe('CommentsOnMyFlights', () => {
  it('does not show the empty state, and reads no comments, when flightlog.org has no readable profile for the pilot', async () => {
    mockGetPilotLogbook.mockResolvedValue({
      pilot: { userId: PILOT_ID, name: `Pilot ${PILOT_ID}`, country: null, club: null },
      flights: [],
    })

    const html = await renderPageHtml()

    expect(html).not.toContain(EMPTY_STATE)
    expect(mockGetCommentsForTripIds).not.toHaveBeenCalled()
  })

  it('still shows the empty state for a real pilot with no comments', async () => {
    mockGetPilotLogbook.mockResolvedValue({
      pilot: { userId: PILOT_ID, name: 'Kari Nordmann', country: 'Norway', club: null },
      flights: [],
    })

    const html = await renderPageHtml()

    expect(html).toContain(EMPTY_STATE)
  })
})
