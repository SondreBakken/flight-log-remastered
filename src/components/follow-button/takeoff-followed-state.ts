'use client'

import { useCallback, useState, useSyncExternalStore } from 'react'
import type { TakeoffRef } from '@/lib/flightlog/types'

type Entry = { followed: boolean; seq: number }

// One entry per takeoff, shared by every TakeoffFollowButton instance. The country list row and
// the takeoff detail page render one takeoff on two routes, and next.config.ts's cacheComponents
// keeps the left route mounted in a hidden Activity. The action's refresh() re-renders only the
// page the click came from, so the hidden instance would keep its old prop and show a stale label.
const entries = new Map<string, Entry>()
const listeners = new Set<() => void>()
let latestSeq = 0

const toKey = ({ countryId, takeoffId }: TakeoffRef) => `${countryId}:${takeoffId}`

function recordTakeoffToggle(key: string, followed: boolean) {
  entries.set(key, { followed, seq: ++latestSeq })
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// The follow state a takeoff button shows: the isFollowed prop, with the newest confirmed toggle
// for this takeoff laid over it until the prop next changes. A prop that arrives after a toggle is
// newer than it (sequence numbers order the two), so the toggle gives way; a button mounted after
// a toggle starts from the current sequence and shows its own prop.
export function useTakeoffFollowedState(takeoff: TakeoffRef, isFollowed: boolean) {
  const key = toKey(takeoff)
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
  const confirmToggle = useCallback((followed: boolean) => recordTakeoffToggle(key, followed), [key])

  return { followed: entry && entry.seq > propSeq ? entry.followed : isFollowed, confirmToggle }
}
