import { cacheLife } from 'next/cache'
import { unstable_rethrow } from 'next/navigation'

export type CachedOutcome<T> = { ok: true; value: T } | { ok: false; error: unknown }

// Runs inside a 'use cache' scope. Next fails `next build` on any error thrown inside a cache
// fill, whatever the caller does with the rejection, so the upstream failure is returned as a
// value instead and rethrown outside the cache by unwrapOutcome. A success is cached for days;
// a failure only for seconds, which keeps it out of the prerender (a request-time hole) and
// stops it from being served for days.
export async function settleForCache<T>(load: () => Promise<T>): Promise<CachedOutcome<T>> {
  try {
    const value = await load()
    cacheLife('days')
    return { ok: true, value }
  } catch (error) {
    unstable_rethrow(error)
    cacheLife('seconds')
    return { ok: false, error }
  }
}

export function unwrapOutcome<T>(outcome: CachedOutcome<T>): T {
  if (!outcome.ok) throw outcome.error
  return outcome.value
}
