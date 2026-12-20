'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchFollowedTakeoffs } from './fetch-followed-takeoffs'

// Only `signed-in` is a known follow state; every other kind is a reason a row has none to show.
export type FollowedTakeoffsState =
  | { kind: 'loading' }
  | { kind: 'signed-out' }
  | { kind: 'unavailable' }
  | { kind: 'signed-in'; followedTakeoffIds: ReadonlySet<number> }

export type FollowedTakeoffs = {
  state: FollowedTakeoffsState
  markFollowed: (takeoffId: number, followed: boolean) => void
}

function setFollowed(followedTakeoffIds: Set<number>, takeoffId: number, followed: boolean) {
  if (followed) followedTakeoffIds.add(takeoffId)
  else followedTakeoffIds.delete(takeoffId)
}

// One read serves every row, repeated on each Activity reveal; a failed re-read keeps the
// known state. Takeoff ids are numbered per country, so only the entries for this countryId
// go into the set.
export function useFollowedTakeoffs(countryId: number): FollowedTakeoffs {
  const [state, setState] = useState<FollowedTakeoffsState>({ kind: 'loading' })
  // Toggles made since the latest read started: that read may have been answered from before
  // them, so its answer is laid under them rather than over them.
  const marksSinceReadStartedRef = useRef(new Map<number, boolean>())

  useEffect(() => {
    let cancelled = false
    const marks = marksSinceReadStartedRef.current
    marks.clear()

    fetchFollowedTakeoffs().then(
      (result) => {
        if (cancelled) return
        if (result.kind === 'signed-out') {
          setState({ kind: 'signed-out' })
          return
        }
        const followedTakeoffIds = new Set(
          result.takeoffs.filter((takeoff) => takeoff.countryId === countryId).map((takeoff) => takeoff.takeoffId),
        )
        for (const [takeoffId, followed] of marks) setFollowed(followedTakeoffIds, takeoffId, followed)
        setState({ kind: 'signed-in', followedTakeoffIds })
      },
      () => {
        if (!cancelled) setState((current) => (current.kind === 'loading' ? { kind: 'unavailable' } : current))
      },
    )

    return () => {
      cancelled = true
    }
  }, [countryId])

  // Keeps the shared set in step with a successful row action, so a row that remounts (name
  // filter, MAX_RENDERED_RESULTS cut) gets its button's isFollowed from the new state, not the
  // fetched one.
  const markFollowed = useCallback((takeoffId: number, followed: boolean) => {
    marksSinceReadStartedRef.current.set(takeoffId, followed)
    setState((current) => {
      if (current.kind !== 'signed-in') return current
      const followedTakeoffIds = new Set(current.followedTakeoffIds)
      setFollowed(followedTakeoffIds, takeoffId, followed)
      return { kind: 'signed-in', followedTakeoffIds }
    })
  }, [])

  return { state, markFollowed }
}
