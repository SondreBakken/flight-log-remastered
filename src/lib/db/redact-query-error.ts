import { postgresErrorCode } from './postgres-error-code'

const UNWRAPPED_MESSAGE = 'database query failed'

// DrizzleQueryError carries the SQL and its bound params, and a param can be a secret (a one-time
// code, an email). Only the driver's message and SQLSTATE are safe to log or keep as a cause.
export function redactQueryError(error: unknown): Error {
  const redacted = new Error(driverMessage(error))
  const code = postgresErrorCode(error)
  return code === undefined ? redacted : Object.assign(redacted, { code })
}

// An error without a cause is not a Drizzle wrapper, so its message may itself hold the SQL.
function driverMessage(error: unknown): string {
  if (!(error instanceof Error) || !(error.cause instanceof Error)) return UNWRAPPED_MESSAGE
  let innermost: Error = error.cause
  while (innermost.cause instanceof Error) innermost = innermost.cause
  return innermost.message
}
