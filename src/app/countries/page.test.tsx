import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const mockConnection = vi.hoisted(() => vi.fn())
vi.mock('next/server', () => ({ connection: mockConnection }))
vi.mock('@/lib/flightlog/countries', () => ({ getCountries: vi.fn() }))
vi.mock('@/lib/flightlog/country-counts', () => ({ getCountryCounts: vi.fn() }))

import { getCountries } from '@/lib/flightlog/countries'
import { getCountryCounts } from '@/lib/flightlog/country-counts'
import { RequestGateTimeoutError } from '@/lib/concurrency/request-gate'
import { Countries } from './page'

const countries = [
  { countryId: 160, name: 'Norway' },
  { countryId: 29, name: 'Bouvet Island' },
]

describe('Countries', () => {
  beforeEach(() => {
    mockConnection.mockReset()
  })

  it('still renders every country when the a=3 counts fetch rejects', async () => {
    vi.mocked(getCountries).mockResolvedValue(countries)
    vi.mocked(getCountryCounts).mockRejectedValue(new Error('a=3 down'))

    render(await Countries())

    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['Bouvet Island', 'Norway'])
    expect(screen.queryByText(/pilots,/)).toBeNull()
    expect(mockConnection).not.toHaveBeenCalled()
  })

  it('stays pending and defers to request time while prerendering when getCountries times out', async () => {
    vi.mocked(getCountries).mockRejectedValue(new RequestGateTimeoutError(8000))
    vi.mocked(getCountryCounts).mockResolvedValue({ pilots: [], clubs: [] })
    mockConnection.mockImplementation(() => new Promise(() => {}))
    const stillPending = Symbol('still pending')

    const outcome = await Promise.race([
      Countries().catch((error: unknown) => error),
      new Promise((resolve) => setTimeout(() => resolve(stillPending), 0)),
    ])

    expect(outcome).toBe(stillPending)
    expect(mockConnection).toHaveBeenCalledTimes(1)
  })

  it('rejects with the same error at request time when getCountries times out', async () => {
    const error = new RequestGateTimeoutError(8000)
    vi.mocked(getCountries).mockRejectedValue(error)
    vi.mocked(getCountryCounts).mockResolvedValue({ pilots: [], clubs: [] })
    mockConnection.mockResolvedValue(undefined)

    await expect(Countries()).rejects.toBe(error)
  })

  it('renders counts and hides 0-club countries when a=3 succeeds', async () => {
    vi.mocked(getCountries).mockResolvedValue(countries)
    vi.mocked(getCountryCounts).mockResolvedValue({ pilots: [[160, 1293]], clubs: [[160, 12]] })

    render(await Countries())

    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['Norway'])
    expect(screen.getByText('1293 pilots, 12 clubs')).toBeTruthy()
  })
})
