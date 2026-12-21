'use client'

import { useCallback, useState, useSyncExternalStore } from 'react'
import type { PilotId, TakeoffRef } from '@/lib/flightlog/types'

type Entry = { followed: boolean; seq: number }

// One entry per followed pilot or takeoff, shared by every follow button for it. The same pilot or
// takeoff renders on several routes, and next.config.ts's cacheComponents keeps a left route
// mounted in a hidden Activity. The action's refresh() re-renders only the page the click came
// from, so a hidden button would keep its old prop and show a stale label on return.
const entries = new Map<string, Entry>()
const listeners = new Set<() => void>()
let latestSeq = 0

function recordToggle(key: string, followed: boolean) {
  entries.set(key, { followed, seq: ++latestSeq })
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// The follow state a button shows: the isFollowed prop, with the newest confirmed toggle for this
// key laid over it until the prop next changes. A prop that arrives after a toggle is newer than
// it (sequence numbers order the two), so the toggle gives way; a button mounted after a toggle
// starts from the current sequence and shows its own prop.
function useFollowedToggle(key: string, isFollowed: boolean) {
  const entry = useSyncExternalStore(
    subscribe,
    () => entries.get(key),
    () => undefined,
  )
  const [seenProp, setSeenProp] = useState(isFollowed)
  const [propSeq, setPropSeq] = useState(() => latestSeq)

  if (seenProp !== isFollowed) {
    setSeenProp(isFollowed)
    setPropSeq(latestSeq)
  }

  // A confirmed action is the truth even when it lands while this button is hidden.
  const confirmToggle = useCallback((followed: boolean) => recordToggle(key, followed), [key])

  return { followed: entry && entry.seq > propSeq ? entry.followed : isFollowed, confirmToggle }
}

export function usePilotFollowedState(pilotId: PilotId, isFollowed: boolean) {
  return useFollowedToggle(`pilot:${pilotId}`, isFollowed)
}

export function useTakeoffFollowedState({ countryId, takeoffId }: TakeoffRef, isFollowed: boolean) {
  return useFollowedToggle(`takeoff:${countryId}:${takeoffId}`, isFollowed)
}
