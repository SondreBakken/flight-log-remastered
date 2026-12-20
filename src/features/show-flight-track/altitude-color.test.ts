import { describe, expect, it } from 'vitest'
import type { TrackPoint } from '@/lib/flightlog/types'
import { buildAltitudeGradient } from './altitude-color'

function point(lon: number, altitude: number, secondsFromStart: number): TrackPoint {
  return { lon, lat: 0, altitude, secondsFromStart }
}

// Colour literals are hand-computed from the ramp constants (low #2563eb, mid [234,179,8],
// high [220,38,38]), not derived from altitudeToColor.
const LOW = 'rgb(37, 99, 235)'
const HIGH = 'rgb(220, 38, 38)'

describe('buildAltitudeGradient stop order', () => {
  it('keeps the peak when tied timestamps put the max first in the array', () => {
    const points = [point(0, 1000, 0), point(0.01, 100, 0), point(0.02, 500, 1)]

    const gradient = buildAltitudeGradient(points, 2)

    expect(gradient.minAltitude).toBe(100)
    expect(gradient.maxAltitude).toBe(1000)
    expect(gradient.stops).toEqual([
      { fraction: 0, color: HIGH },
      { fraction: 0.5, color: LOW },
      { fraction: 1, color: 'rgb(212, 170, 33)' },
    ])
  })

  it('keeps both bucket extremes in array order when seconds dip below earlier values', () => {
    const points = [point(0, 500, 0), point(1, 1000, 9), point(2, 100, 3), point(3, 600, 12)]

    const { stops } = buildAltitudeGradient(points, 2)

    expect(stops.map((stop) => stop.color)).toEqual(['rgb(212, 170, 33)', HIGH, LOW, 'rgb(232, 163, 11)'])
    const fractions = [0, 1 / 3, 2 / 3, 1]
    stops.forEach((stop, i) => expect(stop.fraction).toBeCloseTo(fractions[i], 10))
  })

  it('leaves the order of a monotonic track and the caller points untouched', () => {
    const points = [point(0, 100, 0), point(0.01, 500, 1), point(0.02, 1000, 2)]
    const before = [...points]

    const { stops } = buildAltitudeGradient(points, 256)

    expect(points).toEqual(before)
    points.forEach((p, i) => expect(p).toBe(before[i]))
    expect(stops.map((stop) => stop.fraction)).toEqual([0, 0.5, 1])
  })

  it('does not sort a frozen caller array in place on the short-track path', () => {
    const points = Object.freeze([point(0, 100, 0), point(0.01, 500, 1), point(0.02, 1000, 2)]) as TrackPoint[]

    expect(() => buildAltitudeGradient(points, 256)).not.toThrow()
  })
})
