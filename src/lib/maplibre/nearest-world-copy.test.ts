import { describe, expect, it } from 'vitest'
import { nearestWorldCopy } from './nearest-world-copy'

describe('nearestWorldCopy', () => {
  it.each([
    { name: 'the canonical copy', coordinates: [8.5, 61.6], clickedLng: 8.6, expected: [8.5, 61.6] },
    { name: 'one world east', coordinates: [8.5, 61.6], clickedLng: 368.5, expected: [368.5, 61.6] },
    { name: 'one world west', coordinates: [8.5, 61.6], clickedLng: -351.5, expected: [-351.5, 61.6] },
    { name: 'two worlds east', coordinates: [8.5, 61.6], clickedLng: 728.5, expected: [728.5, 61.6] },
    { name: 'two worlds west', coordinates: [8.5, 61.6], clickedLng: -711.5, expected: [-711.5, 61.6] },
    { name: 'a site near the antimeridian', coordinates: [179, 0], clickedLng: -179.5, expected: [-181, 0] },
    { name: 'a tie to the east keeps the original longitude', coordinates: [0, 0], clickedLng: 180, expected: [0, 0] },
    { name: 'a tie to the west keeps the original longitude', coordinates: [0, 0], clickedLng: -180, expected: [0, 0] },
  ] as const)('$name', ({ coordinates, clickedLng, expected }) => {
    expect(nearestWorldCopy([...coordinates], clickedLng)).toEqual(expected)
  })

  it('returns a new tuple and leaves the input unchanged', () => {
    const coordinates: [number, number] = [8.5, 61.6]

    const copy = nearestWorldCopy(coordinates, 368.5)

    expect(copy).not.toBe(coordinates)
    expect(coordinates).toEqual([8.5, 61.6])
  })
})
