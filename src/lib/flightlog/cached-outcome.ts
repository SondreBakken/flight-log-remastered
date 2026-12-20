import { cacheLife } from 'next/cache'
import { unstable_rethrow } from 'next/navigation'

export type CachedOutcome<T> = { ok: true; value: T } | { ok: false; name: string; message: string }

// Runs inside a 'use cache' scope. Next fails `next build` on any error thrown inside a cache
// fill, whatever the caller does with the rejection, so the upstream failure is returned as a
// value instead and rethrown outside the cache by unwrapOutcome. The value crosses the cache
// boundary through a Flight encode and decode, which in production replaces any Error with a
// redacted one, so the failure carries only its name and message (plain strings) and the original
// error is logged here, where it is still intact. A success is cached for days;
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
    console.error('flightlog.org fetch failed', error)
    const cause = error instanceof Error ? error : new Error(String(error))
    return { ok: false, name: cause.name, message: cause.message }
  }
}

export function unwrapOutcome<T>(outcome: CachedOutcome<T>): T {
  if (!outcome.ok) throw Object.assign(new Error(outcome.message), { name: outcome.name })
  return outcome.value
}
