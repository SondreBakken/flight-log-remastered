'use client'

import { useState } from 'react'

// The value an edit form shows: the server prop, with the value this form last saved laid over it
// until the prop next changes. The prop only updates once the save's router.refresh() lands, so
// without the overlay the row and a reopened form would show the pre-save value in the meantime.
// recordSave takes the value as the server stores it: an overlay equal to an unchanged prop is
// never dropped, so a raw typed value the server normalizes would shadow the stored one for good.
export function useLatestSavedValue<T>(serverValue: T) {
  const [saved, setSaved] = useState<{ value: T } | null>(null)
  const [seenServerValue, setSeenServerValue] = useState(serverValue)

  // A new prop is newer than any save made against the old one, so the saved value gives way.
  if (!Object.is(seenServerValue, serverValue)) {
    setSeenServerValue(serverValue)
    setSaved(null)
  }

  return {
    value: saved ? saved.value : serverValue,
    recordSave: (value: T) => setSaved({ value }),
  }
}
