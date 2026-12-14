'use client'

import { useCallback, useLayoutEffect, useRef, useState } from 'react'

// The follow state a button shows: the server's isFollowed prop, with a toggle confirmed by this
// button's own action laid over it until the prop next changes or the page is hidden. The prop
// alone cannot show a toggle yet, because the page's follow state is only re-resolved after the
// action's refresh() lands. A copy seeded from the prop once would ignore every later prop, and
// next.config.ts's cacheComponents keeps a left page mounted in a hidden Activity, so the copy
// would survive the visit and show stale state on return.
export function useFollowedState(isFollowed: boolean) {
  const [toggled, setToggled] = useState<boolean | null>(null)
  const [seenProp, setSeenProp] = useState(isFollowed)
  const isVisibleRef = useRef(false)

  // A new prop is newer than any toggle made against the old one, so the toggle gives way.
  if (seenProp !== isFollowed) {
    setSeenProp(isFollowed)
    setToggled(null)
  }

  // The cleanup runs when the page is hidden as well as on unmount. A hidden page's prop may
  // never change (a toggle elsewhere only reaches it through the next render), so the toggle is
  // dropped on leaving and the prop shown on return is the one the server resolves then.
  useLayoutEffect(() => {
    isVisibleRef.current = true
    return () => {
      isVisibleRef.current = false
      setToggled(null)
    }
  }, [])

  // An action that finishes while the page is hidden must not leave a toggle for the return.
  const confirmToggle = useCallback((followed: boolean) => {
    if (isVisibleRef.current) setToggled(followed)
  }, [])

  return { followed: toggled ?? isFollowed, confirmToggle }
}
