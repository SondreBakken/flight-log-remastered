'use client'

import { fetchOwnPilotId } from './fetch-own-pilot-id'
import { useOwnAccountLookup, type OwnAccountLookup } from './use-own-account-lookup'

export type OwnPilotIdState = { kind: 'loading' } | { kind: 'loaded'; pilotId: number | null } | { kind: 'error' }

const OWN_PILOT_ID_LOOKUP: OwnAccountLookup<number | null, OwnPilotIdState> = {
  fetchAnswer: fetchOwnPilotId,
  initialState: { kind: 'loading' },
  toState: (pilotId) => ({ kind: 'loaded', pilotId }),
  failedState: { kind: 'error' },
  failureLog: '[site-nav] failed to load own flightlog pilot id:',
}

// Read after mount, from a route handler, so the root layout this nav sits in stays prerendered.
// The route answers for the session's own user; userId re-runs the lookup when the signed-in user
// changes, and the account flows' change event re-runs it after a pilot id save. Only ever called
// once OwnFlightsNavItem has resolved to 'signed-in'.
export function useOwnPilotId(userId: string): OwnPilotIdState {
  return useOwnAccountLookup(userId, OWN_PILOT_ID_LOOKUP)
}
