import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPilotLogbook } from '@/lib/flightlog/flights'
import { getTakeoffs } from '@/lib/flightlog/takeoffs'
import { getFlownSites } from './fetch-flown-sites'

vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }))
vi.mock('@/lib/flightlog/flights', () => ({
  getPilotLogbook: vi.fn().mockResolvedValue({ pilot: {}, flights: [] }),
}))
vi.mock('@/lib/flightlog/takeoffs', () => ({ getTakeoffs: vi.fn() }))

const PILOT_ID = 900024
const VISITOR_TEXT = 'flightlog.org may be slow or not answering. Try again in a moment.'
const LOG_PREFIX = '[flown-sites] failed to load flown sites:'

// What React hands a caller in production when a 'use cache' function throws.
const MASKED = Object.assign(
  new Error(
    'An error occurred in the Server Components render. The specific message is omitted in production builds to avoid leaking sensitive details. A digest property is included on this error instance which may provide additional details about the specific error.',
  ),
  { digest: '1562932340' },
)

let consoleError: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

function rejectTakeoffsWith(reason: unknown) {
  vi.mocked(getTakeoffs).mockRejectedValue(reason)
}

describe('getFlownSites error state', () => {
  it.each(['production', 'test'])('shows only the visitor text for a masked error when NODE_ENV is %s', async (mode) => {
    vi.stubEnv('NODE_ENV', mode)
    rejectTakeoffsWith(MASKED)

    const result = await getFlownSites(PILOT_ID)

    expect(result).toEqual({ status: 'error', message: VISITOR_TEXT })
  })

  it('shows error.message in development', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    rejectTakeoffsWith(new Error('flightlog.org returned 502'))

    expect(await getFlownSites(PILOT_ID)).toEqual({ status: 'error', message: 'flightlog.org returned 502' })
  })

  it.each(['development', 'production'])('shows the visitor text for a non-Error rejection when NODE_ENV is %s', async (mode) => {
    vi.stubEnv('NODE_ENV', mode)
    rejectTakeoffsWith('boom')

    expect(await getFlownSites(PILOT_ID)).toEqual({ status: 'error', message: VISITOR_TEXT })
  })

  it.each([MASKED, new Error('flightlog.org returned 502'), 'boom'])('logs the original rejection on the server: %s', async (reason) => {
    vi.stubEnv('NODE_ENV', 'production')
    rejectTakeoffsWith(reason)

    await getFlownSites(PILOT_ID)

    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith(LOG_PREFIX, reason)
  })
})

describe('getFlownSites for a pilot with no readable profile', () => {
  const NO_PROFILE = `flightlog.org has no readable profile for pilot ${PILOT_ID}`

  beforeEach(() => {
    vi.mocked(getTakeoffs).mockResolvedValue([])
    vi.mocked(getPilotLogbook).mockResolvedValueOnce({
      pilot: { userId: PILOT_ID, name: `Pilot ${PILOT_ID}`, country: null, club: null },
      flights: [],
    })
  })

  it('shows the cause in development', async () => {
    vi.stubEnv('NODE_ENV', 'development')

    expect(await getFlownSites(PILOT_ID)).toEqual({ status: 'error', message: NO_PROFILE })
  })

  it('shows the visitor text in production', async () => {
    vi.stubEnv('NODE_ENV', 'production')

    expect(await getFlownSites(PILOT_ID)).toEqual({ status: 'error', message: VISITOR_TEXT })
  })

  it('logs the failure once', async () => {
    vi.stubEnv('NODE_ENV', 'production')

    await getFlownSites(PILOT_ID)

    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith(LOG_PREFIX, new Error(NO_PROFILE))
  })
})
