'use client'

import { useEffect, useState } from 'react'
import { subscribeOwnVerificationChanged } from '@/lib/profiles/own-verification-changed'
import { fetchOwnPilotId } from './fetch-own-pilot-id'

export type OwnPilotIdState = { kind: 'loading' } | { kind: 'loaded'; pilotId: number | null } | { kind: 'error' }

// Read after mount, from a route handler, so the root layout this nav sits in stays prerendered.
// The route answers for the session's own user; userId re-runs the lookup when the signed-in user
// changes, and the account flows' change event re-runs it after a pilot id save. Only ever called
// once OwnFlightsNavItem has resolved to 'signed-in'.
export function useOwnPilotId(userId: string): OwnPilotIdState {
  const [state, setState] = useState<OwnPilotIdState>({ kind: 'loading' })

  useEffect(() => {
    // Only the newest request may write: a slower, older answer would resurrect a stale pilot id.
    let latestRequest = 0
    let isMounted = true

    const load = () => {
      const request = ++latestRequest
      fetchOwnPilotId()
        .then((pilotId) => {
          if (isMounted && request === latestRequest) setState({ kind: 'loaded', pilotId })
        })
        .catch((error: unknown) => {
          console.error('[site-nav] failed to load own flightlog pilot id:', error)
          if (isMounted && request === latestRequest) setState({ kind: 'error' })
        })
    }

    load()
    const unsubscribe = subscribeOwnVerificationChanged(load)

    return () => {
      isMounted = false
      unsubscribe()
    }
  }, [userId])

  return state
}
