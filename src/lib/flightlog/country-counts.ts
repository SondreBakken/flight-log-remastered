import 'server-only'
import { cacheTag } from 'next/cache'
import { settleForCache, unwrapOutcome } from './cached-outcome'
import { fetchFlightlogText, FLIGHTLOG_ORIGIN } from './http'
import { parseCountryCounts } from './parse-country-counts'

// Entry arrays, not Maps: the cached value must serialise cleanly.
export type CountryCountEntries = {
  pilots: [number, number][]
  clubs: [number, number][]
}

// Throws on a successful response that parses to no club counts, so an unreadable page is never
// cached for days (same throw-on-unrecognised pattern as parseClubs): settleForCache caches
// that failure for seconds only and getCountryCounts rethrows it. The caller
// (src/app/countries/page.tsx) catches and falls back to the plain country list.
export async function getCountryCounts(): Promise<CountryCountEntries> {
  return unwrapOutcome(await getCountryCountsOutcome())
}

async function getCountryCountsOutcome() {
  'use cache'
  cacheTag('country-counts')

  return settleForCache(async () => {
    const html = await fetchFlightlogText('/fl.html?l=1&a=3', { referer: FLIGHTLOG_ORIGIN })
    const counts = parseCountryCounts(html)
    if (counts.clubs.size === 0) {
      throw new Error('Country counts markup not recognised (a=3): no club counts parsed')
    }
    return { pilots: [...counts.pilots], clubs: [...counts.clubs] }
  })
}
