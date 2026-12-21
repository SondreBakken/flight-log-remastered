'use client'

import { useEffect, useState } from 'react'
import { subscribeOwnVerificationChanged } from '@/lib/profiles/own-verification-changed'
import { createNewestRequest } from './newest-request'

// Declare it as a module-level const: it is an effect dependency, so a new object per render would
// re-run the effect after every setState.
export type OwnAccountLookup<Answer, State> = {
  fetchAnswer: () => Promise<Answer>
  initialState: State
  toState: (answer: Answer) => State
  failedState: State
  failureLog: string
}

// Fetches an own-account answer after mount, re-fetching when userId changes and when the account
// flows report a change. State is never reset to initialState on a refetch, so the UI does not flash.
export function useOwnAccountLookup<Answer, State>(userId: string, lookup: OwnAccountLookup<Answer, State>): State {
  const [state, setState] = useState<State>(lookup.initialState)

  useEffect(() => {
    const newestRequest = createNewestRequest()
    let isMounted = true

    const load = () => {
      const request = newestRequest.begin()
      lookup
        .fetchAnswer()
        .then((answer) => {
          if (isMounted && newestRequest.isLatest(request)) setState(lookup.toState(answer))
        })
        .catch((error: unknown) => {
          console.error(lookup.failureLog, error)
          if (isMounted && newestRequest.isLatest(request)) setState(lookup.failedState)
        })
    }

    load()
    const unsubscribe = subscribeOwnVerificationChanged(load)

    return () => {
      isMounted = false
      unsubscribe()
    }
  }, [userId, lookup])

  return state
}
