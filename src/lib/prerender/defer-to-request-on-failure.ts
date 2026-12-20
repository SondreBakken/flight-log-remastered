import { unstable_rethrow } from 'next/navigation'
import { connection } from 'next/server'

// A build-time upstream failure must not abort `next build`: during prerender `connection()`
// never resolves, so the enclosing Suspense boundary ships as a postponed hole that renders at
// request time. At request time it resolves at once and the fresh render's error surfaces as
// it would without this helper. Control-flow errors (notFound, prerender abort) pass through
// first so they are not mistaken for an upstream failure.
export async function deferToRequestOnFailure<T>(load: Promise<T>): Promise<T> {
  try {
    return await load
  } catch (error) {
    unstable_rethrow(error)
    await connection()
    throw error
  }
}
