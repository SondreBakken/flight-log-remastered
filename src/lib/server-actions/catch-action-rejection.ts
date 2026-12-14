export const GENERIC_ACTION_ERROR_MESSAGE = 'Something went wrong. Try again.'

// A server action call can reject instead of returning a result: offline, the call fails in the
// client and never reaches the action; on the server, an unguarded await such as the session
// lookup throws. Awaited inside startTransition or passed through useActionState, an uncaught rejection is
// rethrown in render and replaces the page with src/app/error.tsx, so callers wrap only the action call and keep their
// existing `status === 'error'` branch as the single failure path.
export async function catchActionRejection<Result>(
  action: Promise<Result>,
): Promise<Result | { status: 'error'; message: string }> {
  try {
    return await action
  } catch {
    return { status: 'error', message: GENERIC_ACTION_ERROR_MESSAGE }
  }
}
