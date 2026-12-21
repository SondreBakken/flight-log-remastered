import { describe, expect, it } from 'vitest'
import { createNewestRequest } from './newest-request'

describe('createNewestRequest', () => {
  it('counts the request just begun as the latest', () => {
    const newest = createNewestRequest()

    const first = newest.begin()

    expect(newest.isLatest(first)).toBe(true)
  })

  it('stops counting an earlier request as latest once a newer one begins', () => {
    const newest = createNewestRequest()

    const first = newest.begin()
    const second = newest.begin()

    expect(newest.isLatest(first)).toBe(false)
    expect(newest.isLatest(second)).toBe(true)
  })

  it('keeps separate counters per instance', () => {
    const a = createNewestRequest()
    const b = createNewestRequest()

    const fromA = a.begin()
    b.begin()
    b.begin()

    expect(a.isLatest(fromA)).toBe(true)
  })
})
