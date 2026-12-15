import { describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useContentStable } from './use-content-stable'

function stabilize<T extends Parameters<typeof useContentStable>[0]>(values: T[]): T[] {
  const { result, rerender } = renderHook<T, { value: T }>(({ value }) => useContentStable(value), {
    initialProps: { value: values[0]! },
  })
  const returned: T[] = [result.current]
  for (const value of values.slice(1)) {
    rerender({ value })
    returned.push(result.current)
  }
  return returned
}

describe('useContentStable', () => {
  it('returns the previous reference while the content is equal and the new one once it changes', () => {
    const a = [{ id: 1 }]
    const b = [{ id: 2 }]
    const copyOfB = [{ id: 2 }]

    const [first, second, third] = stabilize([a, b, copyOfB])

    expect(first).toBe(a)
    expect(second).toBe(b)
    expect(third).toBe(b)
  })

  it('returns the copy when the content returns to an earlier value after a change', () => {
    const a = [{ id: 1 }]
    const b = [{ id: 2 }]
    const copyOfA = [{ id: 1 }]

    const returned = stabilize([a, b, copyOfA])

    expect(returned[2]).toBe(copyOfA)
  })

  it.each([
    ['different key order', { a: 1, b: 2 }, { b: 2, a: 1 }],
    ['NaN with NaN', { a: NaN }, { a: NaN }],
    ['two empty arrays', [], []],
    ['nested arrays', { turnpointIndices: [1, [2, 3]] }, { turnpointIndices: [1, [2, 3]] }],
    ['null with null', null, null],
  ])('treats %s as equal content', (_label, first, second) => {
    const [, kept] = stabilize([first, second])

    expect(kept).toBe(first)
  })

  it.each([
    ['array length', [1, 2], [1, 2, 3]],
    ['item order', [1, 2], [2, 1]],
    ['an array with an object', [], {}],
    ['null with an object', null, {}],
    ['an object with null', {}, null],
    ['an undefined value under different keys', { a: undefined }, { b: undefined }],
    ['a nested value', { a: { b: 1 } }, { a: { b: 2 } }],
    ['a different key count', { a: 1 }, { a: 1, b: 2 }],
    ['0 with -0', [0], [-0]],
  ])('treats %s as changed content', (_label, first, second) => {
    const [, kept] = stabilize([first, second])

    expect(kept).toBe(second)
  })

  it('does not compare again while neither reference changed', () => {
    let reads = 0
    const countingItem = (lat: number) => ({
      get lat() {
        reads += 1
        return lat
      },
    })
    const initial = [countingItem(1)]
    const { rerender } = renderHook(({ value }) => useContentStable(value), { initialProps: { value: initial } })

    rerender({ value: initial })
    expect(reads).toBe(0)

    const copy = [countingItem(1)]
    rerender({ value: copy })
    const readsAfterFirstCompare = reads
    expect(readsAfterFirstCompare).toBeGreaterThan(0)

    rerender({ value: copy })
    expect(reads).toBe(readsAfterFirstCompare)
  })
})
