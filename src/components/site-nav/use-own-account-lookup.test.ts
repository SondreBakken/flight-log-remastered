import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { notifyOwnVerificationChanged } from '@/lib/profiles/own-verification-changed'
import { useOwnAccountLookup, type OwnAccountLookup } from './use-own-account-lookup'

const fetchAnswer = vi.fn<() => Promise<number | null>>()

const LOOKUP: OwnAccountLookup<number | null, string> = {
  fetchAnswer: () => fetchAnswer(),
  initialState: 'initial',
  toState: (answer) => `answer:${answer}`,
  failedState: 'failed',
  failureLog: '[test] lookup failed:',
}

const THROWING_LOOKUP: OwnAccountLookup<number | null, string> = {
  ...LOOKUP,
  toState: () => {
    throw new Error('mapping blew up')
  },
}

beforeEach(() => {
  fetchAnswer.mockReset()
})

describe('useOwnAccountLookup', () => {
  it('returns the initial state first, then the mapped answer', async () => {
    fetchAnswer.mockResolvedValue(7)

    const { result } = renderHook(() => useOwnAccountLookup('user-1', LOOKUP))

    expect(result.current).toBe('initial')
    await waitFor(() => expect(result.current).toBe('answer:7'))
  })

  it('maps a null answer through toState instead of treating it as a failure', async () => {
    fetchAnswer.mockResolvedValue(null)

    const { result } = renderHook(() => useOwnAccountLookup('user-1', LOOKUP))

    await waitFor(() => expect(result.current).toBe('answer:null'))
  })

  it('gives the failed state and logs the failure log with the error on a rejection', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failure = new Error('down')
    fetchAnswer.mockRejectedValue(failure)

    const { result } = renderHook(() => useOwnAccountLookup('user-1', LOOKUP))

    await waitFor(() => expect(result.current).toBe('failed'))
    expect(consoleError).toHaveBeenCalledWith('[test] lookup failed:', failure)
    consoleError.mockRestore()
  })

  it('gives the failed state and logs when toState throws', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    fetchAnswer.mockResolvedValue(7)

    const { result } = renderHook(() => useOwnAccountLookup('user-1', THROWING_LOOKUP))

    await waitFor(() => expect(result.current).toBe('failed'))
    expect(consoleError).toHaveBeenCalledWith('[test] lookup failed:', expect.objectContaining({ message: 'mapping blew up' }))
    consoleError.mockRestore()
  })

  it('ignores an older answer that resolves after a newer one', async () => {
    let resolveOlder!: (answer: number | null) => void
    fetchAnswer.mockReturnValueOnce(new Promise((resolve) => (resolveOlder = resolve))).mockResolvedValueOnce(99)

    const { result } = renderHook(() => useOwnAccountLookup('user-1', LOOKUP))
    act(() => notifyOwnVerificationChanged())
    await waitFor(() => expect(result.current).toBe('answer:99'))
    await act(async () => resolveOlder(7))

    expect(result.current).toBe('answer:99')
  })

  it('ignores an older rejection that settles after a newer success', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    let rejectOlder!: (reason: Error) => void
    fetchAnswer.mockReturnValueOnce(new Promise((_resolve, reject) => (rejectOlder = reject))).mockResolvedValueOnce(99)

    const { result } = renderHook(() => useOwnAccountLookup('user-1', LOOKUP))
    act(() => notifyOwnVerificationChanged())
    await waitFor(() => expect(result.current).toBe('answer:99'))
    await act(async () => rejectOlder(new Error('older failed')))

    expect(result.current).toBe('answer:99')
    consoleError.mockRestore()
  })

  // A userId change, not an unmount: React 19 drops a setState after unmount, so only a rerender
  // with a newer lookup can tell a guarded effect from an unguarded one.
  it('a late answer for a stale userId does not clobber a newer one', async () => {
    let resolveStale!: (answer: number | null) => void
    fetchAnswer.mockReturnValueOnce(new Promise((resolve) => (resolveStale = resolve))).mockResolvedValueOnce(99)

    const { result, rerender } = renderHook(({ userId }) => useOwnAccountLookup(userId, LOOKUP), {
      initialProps: { userId: 'user-1' },
    })
    rerender({ userId: 'user-2' })
    await waitFor(() => expect(result.current).toBe('answer:99'))
    await act(async () => resolveStale(7))

    expect(result.current).toBe('answer:99')
  })

  it('refetches on notify without reverting to the initial state while the request is pending', async () => {
    let resolveRefetch!: (answer: number | null) => void
    fetchAnswer.mockResolvedValueOnce(7).mockReturnValueOnce(new Promise((resolve) => (resolveRefetch = resolve)))

    const { result } = renderHook(() => useOwnAccountLookup('user-1', LOOKUP))
    await waitFor(() => expect(result.current).toBe('answer:7'))
    act(() => notifyOwnVerificationChanged())

    expect(result.current).toBe('answer:7')
    await act(async () => resolveRefetch(8))
    expect(result.current).toBe('answer:8')
  })

  it('does not refetch on notify after unmount', async () => {
    fetchAnswer.mockResolvedValue(7)

    const { result, unmount } = renderHook(() => useOwnAccountLookup('user-1', LOOKUP))
    await waitFor(() => expect(result.current).toBe('answer:7'))
    unmount()
    act(() => notifyOwnVerificationChanged())

    expect(fetchAnswer).toHaveBeenCalledTimes(1)
  })
})
