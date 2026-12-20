import { Activity, createElement, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useFollowedTakeoffs } from './use-followed-takeoffs'

function answerWith(status: number, body: unknown) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

function renderInActivity() {
  let mode: 'visible' | 'hidden' = 'visible'
  // ActivityProps requires children in props, which createElement's overloads only accept there.
  // eslint-disable-next-line react/no-children-prop
  const wrapper = ({ children }: { children: ReactNode }) => createElement(Activity, { mode, children })
  const rendered = renderHook(() => useFollowedTakeoffs(160), { wrapper })
  return {
    ...rendered,
    setMode(next: 'visible' | 'hidden') {
      mode = next
      rendered.rerender()
    },
  }
}

describe('useFollowedTakeoffs', () => {
  it('starts loading before the request settles', () => {
    answerWith(200, { takeoffs: [] })

    const { result } = renderHook(() => useFollowedTakeoffs(160))

    expect(result.current.state).toEqual({ kind: 'loading' })
  })

  it("keeps only this country's takeoffs, since ids repeat across countries", async () => {
    answerWith(200, {
      takeoffs: [
        { countryId: 160, takeoffId: 5 },
        { countryId: 203, takeoffId: 6 },
        { countryId: 203, takeoffId: 5 },
      ],
    })

    const { result } = renderHook(() => useFollowedTakeoffs(160))

    await waitFor(() => expect(result.current.state).toEqual({ kind: 'signed-in', followedTakeoffIds: new Set([5]) }))
  })

  it('is signed-out on a 401', async () => {
    answerWith(401, { error: 'signed-out' })

    const { result } = renderHook(() => useFollowedTakeoffs(160))

    await waitFor(() => expect(result.current.state).toEqual({ kind: 'signed-out' }))
  })

  it('is unavailable on a 503', async () => {
    answerWith(503, { error: 'follows-unavailable' })

    const { result } = renderHook(() => useFollowedTakeoffs(160))

    await waitFor(() => expect(result.current.state).toEqual({ kind: 'unavailable' }))
  })

  it('is unavailable on a network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))

    const { result } = renderHook(() => useFollowedTakeoffs(160))

    await waitFor(() => expect(result.current.state).toEqual({ kind: 'unavailable' }))
  })

  it('markFollowed adds and removes a takeoff in the set', async () => {
    answerWith(200, { takeoffs: [{ countryId: 160, takeoffId: 5 }] })
    const { result } = renderHook(() => useFollowedTakeoffs(160))
    await waitFor(() => expect(result.current.state.kind).toBe('signed-in'))

    act(() => result.current.markFollowed(9, true))
    expect(result.current.state).toEqual({ kind: 'signed-in', followedTakeoffIds: new Set([5, 9]) })

    act(() => result.current.markFollowed(5, false))
    expect(result.current.state).toEqual({ kind: 'signed-in', followedTakeoffIds: new Set([9]) })
  })

  it('markFollowed leaves a non-signed-in state alone', async () => {
    answerWith(401, { error: 'signed-out' })
    const { result } = renderHook(() => useFollowedTakeoffs(160))
    await waitFor(() => expect(result.current.state.kind).toBe('signed-out'))

    act(() => result.current.markFollowed(9, true))

    expect(result.current.state).toEqual({ kind: 'signed-out' })
  })
})

describe('useFollowedTakeoffs, a read that is overtaken by a toggle', () => {
  function stubReadsAnsweredByHand() {
    const answers: Array<(takeoffIds: number[]) => void> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            answers.push((takeoffIds) =>
              resolve(new Response(JSON.stringify({ takeoffs: takeoffIds.map((takeoffId) => ({ countryId: 160, takeoffId })) }), { status: 200 })),
            )
          }),
      ),
    )
    return answers
  }

  it('keeps a toggle made while a later read was pending, and drops it once a newer read starts', async () => {
    const answers = stubReadsAnsweredByHand()
    const { result, setMode } = renderInActivity()
    await act(async () => answers[0]([5]))
    await waitFor(() => expect(result.current.state).toEqual({ kind: 'signed-in', followedTakeoffIds: new Set([5]) }))

    setMode('hidden')
    setMode('visible')
    await waitFor(() => expect(answers).toHaveLength(2))
    act(() => result.current.markFollowed(9, true))
    await act(async () => answers[1]([5]))

    expect(result.current.state).toEqual({ kind: 'signed-in', followedTakeoffIds: new Set([5, 9]) })

    setMode('hidden')
    setMode('visible')
    await waitFor(() => expect(answers).toHaveLength(3))
    await act(async () => answers[2]([5]))

    expect(result.current.state).toEqual({ kind: 'signed-in', followedTakeoffIds: new Set([5]) })
  })

  it('replays an unfollow over a later read that still lists the takeoff', async () => {
    const answers = stubReadsAnsweredByHand()
    const { result, setMode } = renderInActivity()
    await act(async () => answers[0]([5]))
    await waitFor(() => expect(result.current.state.kind).toBe('signed-in'))

    setMode('hidden')
    setMode('visible')
    await waitFor(() => expect(answers).toHaveLength(2))
    act(() => result.current.markFollowed(5, false))
    await act(async () => answers[1]([5]))

    expect(result.current.state).toEqual({ kind: 'signed-in', followedTakeoffIds: new Set() })
  })
})

describe('useFollowedTakeoffs, a read that fails after the state is known', () => {
  function stubReadsSettledByHand() {
    const settlers: Array<{ answer: (status: number, body: unknown) => void; fail: () => void }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve, reject) => {
            settlers.push({
              answer: (status, body) => resolve(new Response(JSON.stringify(body), { status })),
              fail: () => reject(new TypeError('offline')),
            })
          }),
      ),
    )
    return settlers
  }

  async function revealAndFailRead(settlers: ReturnType<typeof stubReadsSettledByHand>, setMode: (mode: 'visible' | 'hidden') => void) {
    setMode('hidden')
    setMode('visible')
    await waitFor(() => expect(settlers).toHaveLength(2))
    await act(async () => {
      settlers[1].fail()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  it('keeps signed-in, with toggles made since, when the re-read fails', async () => {
    const settlers = stubReadsSettledByHand()
    const { result, setMode } = renderInActivity()
    await act(async () => settlers[0].answer(200, { takeoffs: [{ countryId: 160, takeoffId: 5 }] }))
    await waitFor(() => expect(result.current.state.kind).toBe('signed-in'))
    act(() => result.current.markFollowed(9, true))

    await revealAndFailRead(settlers, setMode)

    expect(result.current.state).toEqual({ kind: 'signed-in', followedTakeoffIds: new Set([5, 9]) })
  })

  it('keeps signed-out when the re-read fails', async () => {
    const settlers = stubReadsSettledByHand()
    const { result, setMode } = renderInActivity()
    await act(async () => settlers[0].answer(401, { error: 'signed-out' }))
    await waitFor(() => expect(result.current.state.kind).toBe('signed-out'))

    await revealAndFailRead(settlers, setMode)

    expect(result.current.state).toEqual({ kind: 'signed-out' })
  })
})
