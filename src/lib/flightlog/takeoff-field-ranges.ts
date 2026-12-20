import type { GeoPoint } from '@/lib/geo/distance'

// The single definition of which lat/lon/wind values a takeoff row may carry. The producer
// (parseTakeoffs), the wire validator (contract.ts), the wind decoder (wind.ts) and
// hasKnownLocation all read it, so they cannot drift apart.

// Written as positive comparisons so NaN fails them.
export function isInCoordinateRange({ lat, lon }: GeoPoint): boolean {
  return lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180
}

// 0-255 is confirmed across all 6012 sampled Norway rows (see Takeoff.wind in types.ts).
export const WIND_BYTE_MIN = 0
export const WIND_BYTE_MAX = 255

export function isWindByte(wind: number): boolean {
  return Number.isInteger(wind) && wind >= WIND_BYTE_MIN && wind <= WIND_BYTE_MAX
}

export function hasTakeoffFieldsInRange({ lat, lon, wind }: GeoPoint & { wind: number }): boolean {
  return isInCoordinateRange({ lat, lon }) && isWindByte(wind)
}
