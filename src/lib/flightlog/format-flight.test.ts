import { describe, expect, it } from 'vitest'
import type { Flight } from './types'
import { MISSING_VALUE, formatFlightDistance, formatDecimalHours, formatFlightDuration, formatHours, formatKm, formatMetresAsKm, formatTrackDuration } from './format-flight'

const baseFlight: Flight = {
  tripId: 1,
  userId: 12677,
  date: '2026-07-23',
  country: 'Norway',
  takeoff: 'Voss, Hjelle/Gjelle',
  takeoffRef: null,
  glider: 'skywalk Mescal 6',
  duration: '00:30',
  flightCount: 1,
  distanceKm: null,
  openDistanceKm: null,
  note: null,
}

describe('formatKm', () => {
  it.each([
    [1.15, '1.2'],
    [12.35, '12.4'],
    [8.35, '8.4'],
    [1.05, '1.1'],
    [0.25, '0.3'],
    [0, '0.0'],
    [0.05, '0.1'],
    [0.04, '0.0'],
    [391.5, '391.5'],
    [12.3456, '12.3'],
    [1.2349, '1.2'],
  ])('renders %s km as %s', (km, expected) => {
    expect(formatKm(km)).toBe(expected)
  })
})

describe('formatMetresAsKm', () => {
  it.each([
    [1150, '1.2'],
    [12350, '12.4'],
    [1250, '1.3'],
    [0, '0.0'],
    [49.9, '0.0'],
    [50, '0.1'],
    [111194.9, '111.2'],
  ])('renders %s m as %s', (metres, expected) => {
    expect(formatMetresAsKm(metres)).toBe(expected)
  })
})

describe('formatFlightDistance', () => {
  it('rounds a half-tenth distance up', () => {
    expect(formatFlightDistance({ ...baseFlight, distanceKm: 1.15 })).toBe('1.2 km')
  })

  it('falls back to the open distance and rounds it the same way', () => {
    expect(formatFlightDistance({ ...baseFlight, distanceKm: null, openDistanceKm: 12.35 })).toBe('12.4 km')
  })

  it('renders MISSING_VALUE when both distances are null', () => {
    expect(formatFlightDistance(baseFlight)).toBe(MISSING_VALUE)
  })
})

describe('formatFlightDuration', () => {
  it('renders a single-flight row\'s duration unmodified', () => {
    expect(formatFlightDuration(baseFlight)).toBe('00:30')
  })

  it('renders — for a flight with no recorded duration, aggregated or not', () => {
    expect(formatFlightDuration({ ...baseFlight, duration: null, flightCount: 6 })).toBe('—')
  })

  // #68: pilot 12677's own logbook aggregates this exact row as "00:30/ 6" — four rows
  // totalling ten flights, matched against rqtid=1's independently labelled "Time (hours)"
  // column (0.8500h = 5 + 10 + 30 + 6 minutes) — which only reconciles if `duration` is the
  // GROUP TOTAL across `flightCount` flights, never a per-flight duration. Reading a per-flight
  // duration instead overshoots by 4x (211 min vs the true 51 min) for this same pilot.
  //
  // No assertion can verify that a string *means* "total, not per-flight" — meaning is a
  // property of the reader, not the string. What this pins instead is the exact phrasing that
  // was reviewed and confirmed to carry that meaning, so any future edit to it has to be
  // re-reviewed rather than silently drifting to something that once again reads as per-flight
  // (e.g. bringing back the old `"00:30 (6)"` shape, or something equally ambiguous) while still
  // satisfying a looser check.
  it('labels an aggregated row as a total across the flight count, never as a per-flight duration', () => {
    const rendered = formatFlightDuration({ ...baseFlight, duration: '00:30', flightCount: 6 })

    expect(rendered).toBe('00:30 total (6 flights)')
  })

  // Boundary for the `flightCount > 1` branch itself: pilot 12677's own logbook has a
  // `flightCount === 2` aggregated row ("00:10/ 2"), not just the single-flight and
  // six-flight cases above. Without this, a threshold typo (e.g. `> 5`) that renders a
  // two-flight row as a bare, count-less `00:10` — indistinguishable from a single flight,
  // worse than the original defect — would pass the rest of this file.
  it('labels a two-flight aggregated row as a total, not as a bare single-flight duration', () => {
    const rendered = formatFlightDuration({ ...baseFlight, duration: '00:10', flightCount: 2 })

    expect(rendered).toBe('00:10 total (2 flights)')
  })
})

describe('formatHours', () => {
  it('rounds 51 minutes up to 0.9 h despite 0.85 having no exact binary form', () => {
    expect(formatHours(51)).toBe('0.9 h')
  })

  it('formats zero and whole hours', () => {
    expect(formatHours(0)).toBe('0.0 h')
    expect(formatHours(120)).toBe('2.0 h')
  })
})

describe('formatDecimalHours', () => {
  it.each([
    [0.85, '0.9'],
    [1.15, '1.2'],
    [0, '0.0'],
    [1, '1.0'],
    [1.1667, '1.2'],
    [22.5167, '22.5'],
  ])('renders %s h as %s with no suffix', (hours, expected) => {
    expect(formatDecimalHours(hours)).toBe(expected)
  })
})

describe('formatTrackDuration', () => {
  it.each([
    ['0 : 18 : 05', '18 min'],
    ['1 : 05 : 00', '1 h 05 min'],
    ['2 : 00 : 00', '2 h 00 min'],
    ['0 : 59 : 40', '1 h 00 min'],
    ['0 : 00 : 40', '1 min'],
    ['0 : 00 : 10', '0 min'],
    ['0 : 00 : 30', '1 min'],
    ['0 : 00 : 29', '0 min'],
    ['abc', 'abc'],
    ['18:05', '18:05'],
  ])('formats %j as %j', (raw, expected) => {
    expect(formatTrackDuration(raw)).toBe(expected)
  })

  it('returns null for null', () => {
    expect(formatTrackDuration(null)).toBeNull()
  })
})

describe('MISSING_VALUE', () => {
  it('is the placeholder both flight formatters return for a missing value', () => {
    expect(formatFlightDistance(baseFlight)).toBe(MISSING_VALUE)
    expect(formatFlightDuration({ ...baseFlight, duration: null })).toBe(MISSING_VALUE)
  })
})
