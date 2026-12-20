import { beforeEach, describe, expect, it, vi } from 'vitest'

// The real fetchers import 'server-only', which throws on plain import outside a
// react-server bundling context — mocking the whole module (hoisted above these imports
// by Vitest) means that code never runs, so this test never touches the network.
const mockConnection = vi.hoisted(() => vi.fn())
vi.mock('next/server', () => ({ connection: mockConnection }))
vi.mock('@/lib/flightlog/clubs', () => ({ getClubs: vi.fn() }))
vi.mock('@/lib/flightlog/countries', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/flightlog/countries')>()),
  getCountries: vi.fn(),
}))

// Mocked to a two-id set local to this file (not the real production list, currently just
// [160]) and — deliberately — exporting ONLY CURATED_CLUB_COUNTRY_IDS, not
// CURATED_TAKEOFF_COUNTRY_IDS. curated-countries.ts's own doc comment says the two curations
// answer different questions and only coincide today (both [160]) because they happened to be
// measured in the same pass; nothing enforced that distinction here before. Two DIFFERENT ids
// makes a structural match on the wrong array visibly wrong rather than accidentally correct,
// and since the real CURATED_TAKEOFF_COUNTRY_IDS isn't part of this mock at all, generateStaticParams
// reading it instead of CURATED_CLUB_COUNTRY_IDS resolves to undefined and throws at test time
// (the same technique route.test.ts already uses for the takeoffs route's own
// generateStaticParams test).
vi.mock('@/lib/flightlog/curated-countries', () => ({
  CURATED_CLUB_COUNTRY_IDS: [160, 203],
}))

import { getClubs } from '@/lib/flightlog/clubs'
import { getCountries } from '@/lib/flightlog/countries'
import { RequestGateTimeoutError } from '@/lib/concurrency/request-gate'
import { CURATED_CLUB_COUNTRY_IDS } from '@/lib/flightlog/curated-countries'
import { Clubs, generateMetadata, generateStaticParams } from './page'

const mockedGetClubs = vi.mocked(getClubs)
const mockedGetCountries = vi.mocked(getCountries)

const NORWAY_AND_SWEDEN = [
  { countryId: 160, name: 'Norway' },
  { countryId: 203, name: 'Sweden' },
]
const CLUB = { clubId: 32, name: 'Jetta Luftsportsklubb', memberCount: 18 }
const NEVER = () => new Promise<never>(() => {})
const STILL_PENDING = Symbol('still pending')
const settleWithin = (promise: Promise<unknown>) =>
  Promise.race([promise.catch((error: unknown) => error), new Promise((resolve) => setTimeout(() => resolve(STILL_PENDING), 0))])

beforeEach(() => {
  mockConnection.mockReset()
})

describe('generateStaticParams', () => {
  it('returns exactly the curated CLUB country ids, as canonical decimal strings — not CURATED_TAKEOFF_COUNTRY_IDS, which this mock deliberately leaves undefined', async () => {
    expect(await generateStaticParams()).toEqual(CURATED_CLUB_COUNTRY_IDS.map((countryId) => ({ countryId: String(countryId) })))
  })
})

describe('Clubs route guard', () => {
  it.each(['0', '-5', 'abc', ''])(
    'renders notFound for a malformed countryId %j without calling either fetcher',
    async (countryId) => {
      await expect(Clubs({ params: Promise.resolve({ countryId }) })).rejects.toMatchObject({
        digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
      })
      expect(mockedGetClubs).not.toHaveBeenCalled()
      expect(mockedGetCountries).not.toHaveBeenCalled()
    },
  )

  // Every alias here normalises to 160 under plain `Number()` (and `Number.isInteger` is
  // true for all of them too), so a guard built on `Number()` + `Number.isInteger` alone
  // would render the page for each of them — a distinct URL per alias, none of them
  // prerendered, for content identical to the curated `/countries/160`.
  it.each(['0xA0', '0Xa0', '160.0', '1.6e2', '+160', ' 160 ', '160.', '\n160\t'])(
    'renders notFound for the alias %j even though it normalises to 160, without calling either fetcher',
    async (alias) => {
      await expect(Clubs({ params: Promise.resolve({ countryId: alias }) })).rejects.toMatchObject({
        digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
      })
      expect(mockedGetClubs).not.toHaveBeenCalled()
      expect(mockedGetCountries).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['160', 160, 'Norway'],
    ['203', 203, 'Sweden'],
  ])(
    'fetches clubs and countries and renders the page for id %s',
    async (countryId, expectedId, expectedName) => {
      // Two countries, listed with the match NOT at index 0, so `countries[0]` and
      // `find(country => country.countryId === id)` disagree for the 203 case — and two
      // different requested ids so `getClubs(160)` cannot be hardcoded to satisfy both runs.
      mockedGetCountries.mockResolvedValue([
        { countryId: 160, name: 'Norway' },
        { countryId: 203, name: 'Sweden' },
      ])
      mockedGetClubs.mockResolvedValue([{ clubId: 32, name: 'Jetta Luftsportsklubb', memberCount: 18 }])

      const element = await Clubs({ params: Promise.resolve({ countryId }) })

      expect(mockedGetClubs).toHaveBeenCalledWith(expectedId)
      expect(element.props.countryName).toBe(expectedName)
      expect(element.props.clubs).toEqual([{ clubId: 32, name: 'Jetta Luftsportsklubb', memberCount: 18 }])
    },
  )
})

describe('Clubs upstream failure', () => {
  const params = Promise.resolve({ countryId: '160' })
  const failures = [
    ['getClubs', () => {
      mockedGetCountries.mockResolvedValue(NORWAY_AND_SWEDEN)
      const error = new RequestGateTimeoutError(8000)
      mockedGetClubs.mockRejectedValue(error)
      return error
    }],
    ['getCountries', () => {
      mockedGetClubs.mockResolvedValue([CLUB])
      const error = new RequestGateTimeoutError(8000)
      mockedGetCountries.mockRejectedValue(error)
      return error
    }],
  ] as const

  it.each(failures)('stays pending and defers to request time while prerendering when %s times out', async (_name, fail) => {
    fail()
    mockConnection.mockImplementation(NEVER)

    expect(await settleWithin(Clubs({ params }))).toBe(STILL_PENDING)
    expect(mockConnection).toHaveBeenCalledTimes(1)
  })

  it.each(failures)('rejects with the same error at request time when %s times out', async (_name, fail) => {
    const error = fail()
    mockConnection.mockResolvedValue(undefined)

    await expect(Clubs({ params })).rejects.toBe(error)
  })

  it('serves data at request time once the fetchers resolve again', async () => {
    mockedGetCountries.mockResolvedValue(NORWAY_AND_SWEDEN)
    mockedGetClubs.mockResolvedValue([CLUB])
    mockConnection.mockResolvedValue(undefined)

    const element = await Clubs({ params })

    expect(element.props.countryName).toBe('Norway')
    expect(element.props.clubs).toEqual([CLUB])
    expect(mockConnection).not.toHaveBeenCalled()
  })
})

describe('generateMetadata', () => {
  const COUNTRIES = [
    { countryId: 160, name: 'Norway' },
    { countryId: 203, name: 'Sweden' },
  ]
  const metadataFor = (countryId: string) => generateMetadata({ params: Promise.resolve({ countryId }) })

  it('titles with the country name from the list, matching by id rather than position', async () => {
    mockedGetCountries.mockResolvedValue(COUNTRIES)

    expect(await metadataFor('203')).toEqual({ title: 'Sweden' })
  })

  it('falls back to `Country <id>` for a well-formed id missing from the list, without notFound', async () => {
    mockedGetCountries.mockResolvedValue(COUNTRIES)

    expect(await metadataFor('999')).toEqual({ title: 'Country 999' })
  })

  it('falls back to `Country <id>` instead of throwing when getCountries rejects', async () => {
    mockedGetCountries.mockRejectedValue(new RequestGateTimeoutError(8000))

    expect(await metadataFor('160')).toEqual({ title: 'Country 160' })
  })

  it.each(['160.0', '0xA0', '0', 'abc'])('renders notFound for the malformed id %j without fetching', async (countryId) => {
    await expect(metadataFor(countryId)).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' })
    expect(mockedGetCountries).not.toHaveBeenCalled()
  })
})
