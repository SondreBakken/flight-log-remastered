'use client'

import { fetchOwnVerification, type OwnVerificationStatus } from './fetch-own-verification'
import { useOwnAccountLookup, type OwnAccountLookup } from './use-own-account-lookup'

const OWN_VERIFICATION_LOOKUP: OwnAccountLookup<OwnVerificationStatus, boolean> = {
  fetchAnswer: fetchOwnVerification,
  initialState: false,
  toState: (status) => status === 'verified',
  failedState: false,
  failureLog: '[site-nav] failed to load own verification:',
}

// Read after mount, from a route handler, so the root layout this nav sits in stays prerendered.
// True only for a confirmed 'verified': loading, a failed lookup, none and pending all read false,
// so the stamp never shows on a guess. Refetches when the account flows report a change.
export function useIsOwnVerified(userId: string): boolean {
  return useOwnAccountLookup(userId, OWN_VERIFICATION_LOOKUP)
}
