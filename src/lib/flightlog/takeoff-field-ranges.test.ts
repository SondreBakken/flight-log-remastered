import { describe, expect, it } from 'vitest'
import { hasTakeoffFieldsInRange, isInCoordinateRange, isWindByte, WIND_BYTE_MAX, WIND_BYTE_MIN } from './takeoff-field-ranges'

describe('isInCoordinateRange', () => {
  it.each([
    [90, 0], [-90, 0], [0, 180], [0, -180], [60, 10],
  ])('accepts lat %d lon %d (inclusive bounds)', (lat, lon) => {
    expect(isInCoordinateRange({ lat, lon })).toBe(true)
  })

  it.each([
    [90.000001, 0], [-90.000001, 0], [0, 180.000001], [0, -180.000001],
    [Number.NaN, 10], [60, Number.NaN],
  ])('rejects lat %d lon %d', (lat, lon) => {
    expect(isInCoordinateRange({ lat, lon })).toBe(false)
  })
})

describe('wind byte bounds', () => {
  it('exports the bounds isWindByte enforces', () => {
    expect([WIND_BYTE_MIN, WIND_BYTE_MAX]).toEqual([0, 255])
    expect(isWindByte(WIND_BYTE_MAX)).toBe(true)
    expect(isWindByte(WIND_BYTE_MAX + 1)).toBe(false)
    expect(isWindByte(WIND_BYTE_MIN)).toBe(true)
    expect(isWindByte(WIND_BYTE_MIN - 1)).toBe(false)
  })
})

describe('isWindByte', () => {
  it.each([0, 1, 255])('accepts %d', (wind) => {
    expect(isWindByte(wind)).toBe(true)
  })

  it.each([-1, 256, 4.5, Number.NaN])('rejects %d', (wind) => {
    expect(isWindByte(wind)).toBe(false)
  })
})

describe('hasTakeoffFieldsInRange', () => {
  it('requires coordinates and wind to be in range together', () => {
    expect(hasTakeoffFieldsInRange({ lat: 60, lon: 10, wind: 255 })).toBe(true)
    expect(hasTakeoffFieldsInRange({ lat: 100.5, lon: 10, wind: 0 })).toBe(false)
    expect(hasTakeoffFieldsInRange({ lat: 60, lon: 10, wind: 256 })).toBe(false)
  })
})
