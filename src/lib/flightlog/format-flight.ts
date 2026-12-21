import type { Flight } from './types'

// Shown wherever a flight or club figure has no value, so every view spells it the same way.
export const MISSING_VALUE = '\u2014'

// Shared by every view that lists flights (pilot logbook, flight feed) so the two never
// drift into showing the same flight differently.
export function formatFlightDistance(flight: Flight): string {
  const distance = flight.distanceKm ?? flight.openDistanceKm
  return distance === null ? MISSING_VALUE : `${formatKm(distance)} km`
}

// `duration` on an aggregated row (`flightCount > 1`) is the GROUP TOTAL across those flights,
// never a per-flight duration — flightlog.org publishes no per-flight breakdown for one (#68,
// measured against rqtid=1's independently labelled "Time (hours)" column: pilot 12677's own
// logbook has four rows, two of them aggregated, totalling ten flights across 51 minutes, and
// that sum matches the column exactly, 4x under what treating each row's duration as per-flight
// would give). The old `${duration} (${flightCount})` form read as "N flights of duration each"
// — say what the row actually means instead of leaving the total-vs-per-flight relationship
// unstated.
export function formatFlightDuration(flight: Flight): string {
  if (flight.duration === null) return MISSING_VALUE
  return flight.flightCount > 1
    ? `${flight.duration} total (${flight.flightCount} flights)`
    : flight.duration
}

// Pre-rounds to whole tenths of an hour BEFORE dividing back down to a decimal, rather than
// `(minutes / 60).toFixed(1)` — 51 minutes is 0.85h exactly in real numbers, but 0.85 has no
// exact IEEE754 double representation (it stores as ~0.84999999999999997...), so
// `(0.85).toFixed(1)` truncates to "0.8" instead of rounding to "0.9". Rounding to an integer
// (`tenthsOfHour`) first lands on a value `.toFixed(1)` can render correctly, sidestepping the
// binary-fraction boundary entirely instead of landing on it.
function formatTenthsOfHour(minutes: number): string {
  const tenthsOfHour = Math.round(minutes / 6)
  return (tenthsOfHour / 10).toFixed(1)
}

function formatTenthsOfKm(tenths: number): string {
  return (tenths / 10).toFixed(1)
}

// The most decimals any source prints (rqtid=1 spells a distance `242.4000`).
const SOURCE_KM_DECIMALS = 4

// Rounds to the source's own precision before rounding to tenths, because `(1.15).toFixed(1)`
// is "1.1": 1.15 stores as ~1.1499999999999999. Recovering the printed decimal as an integer
// puts a half-tenth on an exact x.5 double that rounds up. Bare number: the column header or
// the caller carries the unit.
export function formatKm(km: number): string {
  const sourceUnits = Math.round(km * 10 ** SOURCE_KM_DECIMALS)
  return formatTenthsOfKm(Math.round(sourceUnits / 10 ** (SOURCE_KM_DECIMALS - 1)))
}

// Metres have no printed precision to recover; `metres / 100` of a whole-metre half-tenth
// (1150 m) is an exact x.5 double, so rounding it goes up where `(metres / 1000).toFixed(1)` would not.
export function formatMetresAsKm(metres: number): string {
  return formatTenthsOfKm(Math.round(metres / 100))
}

export function formatHours(minutes: number): string {
  return `${formatTenthsOfHour(minutes)} h`
}

// For a decimal-hours figure (rqtid=1's "Time (hours)"), which is a whole-minute total, so
// rounding to minutes first recovers the exact minute count. Bare number: the column header
// carries the unit.
export function formatDecimalHours(hours: number): string {
  return formatTenthsOfHour(Math.round(hours * 60))
}

const TRACK_DURATION = /^(\d+)\s*:\s*(\d{1,2})\s*:\s*(\d{1,2})$/

// The KML stats block spells duration `H : MM : SS`. Rounded to the nearest whole minute
// (30 s rounds up); a string in any other shape is returned as is rather than guessed at.
export function formatTrackDuration(raw: string | null): string | null {
  if (raw === null) return null
  const match = raw.match(TRACK_DURATION)
  if (!match) return raw
  const totalSeconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
  const totalMinutes = Math.round(totalSeconds / 60)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return hours === 0 ? `${minutes} min` : `${hours} h ${String(minutes).padStart(2, '0')} min`
}
