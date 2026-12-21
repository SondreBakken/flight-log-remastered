import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Flight } from '@/lib/flightlog/types'
import { evaluateRequirements } from './evaluate-requirements'

let nextTripId = 1
function flight(overrides: Partial<Flight> = {}): Flight {
  return {
    tripId: nextTripId++,
    userId: 12677,
    date: '2026-07-23',
    country: 'Norway',
    takeoff: 'Voss, Hjelle/Gjelle',
    takeoffRef: null,
    glider: 'skywalk Mescal 6',
    duration: '00:10',
    flightCount: 1,
    distanceKm: null,
    openDistanceKm: null,
    note: null,
    ...overrides,
  }
}

describe('evaluateRequirements', () => {
  it('marks an experience item satisfied once the computed value meets the threshold', () => {
    const flights = Array.from({ length: 60 }, () => flight())
    const evaluated = evaluateRequirements('PP3', flights, 'PP2', null, {})
    const totalFlights = evaluated.find((r) => r.id === 'total-flights')
    expect(totalFlights).toMatchObject({ kind: 'experience', current: 60, threshold: 60, satisfied: true })
  })

  it('does not let a null-takeoff row satisfy the PP3 distinct-sites gate', () => {
    const named = ['Voss', 'Sunnfjord', 'Loen', 'Hornindal'].map((takeoff) => flight({ takeoff }))
    const evaluated = evaluateRequirements('PP3', [...named, flight({ takeoff: null })], 'PP2', null, {})
    expect(evaluated.find((r) => r.id === 'distinct-sites')).toMatchObject({
      kind: 'experience',
      current: 4,
      threshold: 5,
      satisfied: false,
    })
  })

  it('marks an experience item unsatisfied below the threshold', () => {
    const flights = [flight()]
    const evaluated = evaluateRequirements('PP3', flights, 'PP2', null, {})
    const totalFlights = evaluated.find((r) => r.id === 'total-flights')
    expect(totalFlights).toMatchObject({ satisfied: false, current: 1 })
  })

  it('carries a duration-threshold item\'s caveat through into the evaluated result', () => {
    const evaluated = evaluateRequirements('PP3', [], 'PP2', null, {})
    const flightsOver20 = evaluated.find((r) => r.id === 'flights-over-20min')
    expect((flightsOver20 as { caveat?: string }).caveat).toMatch(/single flight/)
  })

  it('leaves caveat undefined for an experience item that has none', () => {
    const evaluated = evaluateRequirements('PP3', [], 'PP2', null, {})
    const totalFlights = evaluated.find((r) => r.id === 'total-flights')
    expect((totalFlights as { caveat?: string }).caveat).toBeUndefined()
  })

  it('reads a manual item\'s checked state from the checklist, defaulting to unchecked', () => {
    const evaluated = evaluateRequirements('PP2', [], null, null, { PP2: { 'theory-exam': true } })
    expect(evaluated.find((r) => r.id === 'theory-exam')).toMatchObject({ kind: 'manual', checked: true })
    expect(evaluated.find((r) => r.id === 'practical-skills')).toMatchObject({ kind: 'manual', checked: false })
  })

  describe('tenure', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    function tenureAt(clock: string, levelSetAt: string | null, currentLevel: 'PP2' | 'PP3' = 'PP3') {
      vi.setSystemTime(new Date(clock))
      return evaluateRequirements('PP4', [], currentLevel, levelSetAt, {}).find((r) => r.id === 'held-pp3-12-months')
    }

    it('satisfies a tenure item once levelSetAt is old enough and currentLevel matches sinceLevel', () => {
      expect(tenureAt('2026-01-01T00:00:00.000Z', '2024-01-01T00:00:00.000Z')).toMatchObject({
        kind: 'tenure',
        satisfied: true,
        minMonths: 12,
        monthsHeld: 24,
      })
    })

    it('reports a tenure item as unsatisfied with a null monthsHeld when currentLevel does not match sinceLevel', () => {
      expect(tenureAt('2026-01-01T00:00:00.000Z', null, 'PP2')).toMatchObject({ satisfied: false, monthsHeld: null })
    })

    it('reports a null monthsHeld on another level even when levelSetAt is old', () => {
      expect(tenureAt('2026-01-01T00:00:00.000Z', '2020-01-01T00:00:00.000Z', 'PP2')).toMatchObject({ satisfied: false, monthsHeld: null })
    })

    it('reports a null monthsHeld when levelSetAt is null on the matching level', () => {
      expect(tenureAt('2026-01-01T00:00:00.000Z', null)).toMatchObject({ satisfied: false, monthsHeld: null })
    })

    it('reports a tenure item as unsatisfied when currentLevel matches but not enough time has passed', () => {
      expect(tenureAt('2026-08-27T00:00:00.000Z', '2026-08-26T00:00:00.000Z')).toMatchObject({ monthsHeld: 0, satisfied: false })
    })

    it('never reports a negative monthsHeld when levelSetAt is ahead of the app clock', () => {
      expect(tenureAt('2026-08-27T00:00:00.000Z', '2026-08-27T00:00:01.000Z')).toMatchObject({ monthsHeld: 0, satisfied: false })
    })

    it('needs 366 days across a leap day: 365 days is 11 months, 12 months is met on the anniversary', () => {
      expect(tenureAt('2024-12-31T00:00:00.000Z', '2024-01-01T00:00:00.000Z')).toMatchObject({ satisfied: false, monthsHeld: 11, minMonths: 12 })
      expect(tenureAt('2025-01-01T00:00:00.000Z', '2024-01-01T00:00:00.000Z')).toMatchObject({ satisfied: true, monthsHeld: 12 })
    })

    it('is not met one millisecond before the anniversary time of day', () => {
      expect(tenureAt('2025-01-01T11:59:59.999Z', '2024-01-01T12:00:00.000Z')).toMatchObject({ satisfied: false, monthsHeld: 11 })
      expect(tenureAt('2025-01-01T12:00:00.000Z', '2024-01-01T12:00:00.000Z')).toMatchObject({ satisfied: true, monthsHeld: 12 })
    })

    it('clamps a month-end start to the last day of the target month', () => {
      expect(tenureAt('2025-02-28T00:00:00.000Z', '2024-02-29T00:00:00.000Z')).toMatchObject({ monthsHeld: 12, satisfied: true })
      expect(tenureAt('2024-02-29T00:00:00.000Z', '2024-01-31T00:00:00.000Z')).toMatchObject({ monthsHeld: 1 })
    })
  })
})
