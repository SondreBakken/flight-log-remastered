import 'server-only'
import { cacheTag } from 'next/cache'
import { settleForCache, unwrapOutcome } from './cached-outcome'
import { fetchFlightlogText, FLIGHTLOG_ORIGIN } from './http'
import { parseRegions } from './parse-regions'
import type { Region } from './types'

const REGIONS_FOR_COUNTRY = 10

export async function getRegions(countryId: number): Promise<Region[]> {
  return unwrapOutcome(await getRegionsOutcome(countryId))
}

async function getRegionsOutcome(countryId: number) {
  'use cache'
  // Same per-country tag getClubs and getTakeoffs use — see takeoffs.ts.
  cacheTag(`country-${countryId}`)

  return settleForCache(async () => {
    const html = await fetchFlightlogText(`/fl.html?rqtid=${REGIONS_FOR_COUNTRY}&country_id=${countryId}`, {
      // Same no-natural-referrer reasoning as getTakeoffs/getCountries.
      referer: FLIGHTLOG_ORIGIN,
    })
    return parseRegions(html, countryId)
  })
}
