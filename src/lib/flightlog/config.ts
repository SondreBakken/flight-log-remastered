// Reads process.env.FLIGHTLOG_PILOT_ID, which has no NEXT_PUBLIC_ prefix and is therefore
// never in the client bundle's env shim — importing this from a 'use client' module would
// silently freeze DEFAULT_PILOT_ID at FALLBACK_PILOT_ID in the browser regardless of the
// real env var. 'server-only' turns that mistake into a build/dev-time error instead.
import 'server-only'

import { isValidPilotId } from './types'

export { ENGLISH } from './language'

const FALLBACK_PILOT_ID = 12677

// A blank or malformed value must fall back too, not just an unset one: Number('') is 0 and
// Number('abc') is NaN. Number(undefined) is NaN, so the unset case needs no separate branch.
const configuredPilotId = Number(process.env.FLIGHTLOG_PILOT_ID)

export const DEFAULT_PILOT_ID = isValidPilotId(configuredPilotId) ? configuredPilotId : FALLBACK_PILOT_ID

export function flightlogFlightUrl(tripId: number): string {
  return `https://flightlog.org/fl.html?l=1&a=34&trip_id=${tripId}`
}

export function flightlogTakeoffUrl(countryId: number, takeoffId: number): string {
  return `https://flightlog.org/fl.html?l=1&a=22&country_id=${countryId}&start_id=${takeoffId}`
}
