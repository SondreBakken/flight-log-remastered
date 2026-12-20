import { describe, expect, it, vi } from 'vitest'

// Real getTakeoffs and parseTakeoffs; only the network edge and next's cache are stubbed.
// route.test.ts mocks getTakeoffs wholesale, so it cannot reach the producer-side range filter.
vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }))
vi.mock('@/lib/flightlog/http', () => ({
  fetchFlightlogText: vi.fn(),
  FLIGHTLOG_ORIGIN: 'https://flightlog.org',
}))

import { fetchFlightlogText } from '@/lib/flightlog/http'
import { isTakeoffRows } from './contract'
import { GET } from './route'

const HEAD = '<html><body><table border=1><th>id</th><th>name</th><th>lat</th><th>lon</th><th>wind</th><th>country_id</th><th>region_id</th><th>subregion_id</th><th>altitude</th><th>altitudediff</th>'
function row(id: number, lat: string): string {
  return `<tr><td>${id}</td><td>Site ${id}</td><td>${lat}</td><td>11.34</td><td>56</td><td>160</td><td>6</td><td>0</td><td>180</td><td>0</td></tr>`
}

describe('GET /api/countries/160/takeoffs with an out-of-range upstream row (#475)', () => {
  it('answers 200 with only the in-range row instead of a malformed-response failure', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(fetchFlightlogText).mockResolvedValue(HEAD + row(6246, '60.79') + row(7001, '6073.5') + '</table></body></html>')

    const response = await GET(new Request('http://localhost/api/countries/160/takeoffs'), {
      params: Promise.resolve({ countryId: '160' }),
    })
    const body: unknown = await response.json()

    expect(response.status).toBe(200)
    expect(isTakeoffRows(body)).toBe(true)
    expect(body).toHaveLength(1)
    expect((body as unknown[][])[0][0]).toBe(6246)
  })
})
