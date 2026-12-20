import { describe, expect, it } from 'vitest'
import { isClosedRingRotationOfOwnCoordinates, isRotationOfOwnCoordinates, type LonLat } from './coordinate-rotation'

const A: LonLat = [10, 60]
const B: LonLat = [11, 60]
const C: LonLat = [10, 61]
const BELOW_EPSILON = 5e-7

const offset = (ring: LonLat[]): LonLat[] => ring.map(([lon, lat]) => [lon + BELOW_EPSILON, lat + BELOW_EPSILON])

describe('isClosedRingRotationOfOwnCoordinates', () => {
  it.each([
    ['A', [A, B, C, A]],
    ['B', [B, C, A, B]],
    ['C', [C, A, B, C]],
  ] as Array<[string, LonLat[]]>)('accepts the same triangle listed from start vertex %s', (_start, own) => {
    expect(isClosedRingRotationOfOwnCoordinates([A, B, C, A], own)).toBe(true)
  })

  it('accepts coordinates offset by less than EPSILON', () => {
    expect(isClosedRingRotationOfOwnCoordinates([A, B, C, A], offset([B, C, A, B]))).toBe(true)
  })

  it.each([
    ['a reversed ring', [A, B, C, A], [A, C, B, A]],
    ['an own ring that does not close', [A, B, C, A], [B, C, A, C]],
    ['a candidate that does not close', [A, B, C, B], [A, B, C, A]],
    ['unequal lengths', [A, B, C], [A, B, C, A]],
    ['two empty arrays', [], []],
  ] as Array<[string, LonLat[], LonLat[]]>)('rejects %s', (_name, candidate, own) => {
    expect(isClosedRingRotationOfOwnCoordinates(candidate, own)).toBe(false)
  })
})

describe('isRotationOfOwnCoordinates', () => {
  it('accepts an open list rotated by modulo-n', () => {
    expect(isRotationOfOwnCoordinates([A, B, C], [B, C, A])).toBe(true)
  })

  it('rejects a permutation that is not a rotation', () => {
    expect(isRotationOfOwnCoordinates([A, B, C], [A, C, B])).toBe(false)
  })

  it('rejects unequal lengths even when the shorter list is a prefix', () => {
    expect(isRotationOfOwnCoordinates([A, B], [A, B, C])).toBe(false)
  })
})
