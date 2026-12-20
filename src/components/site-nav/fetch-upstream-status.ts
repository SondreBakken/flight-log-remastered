import { UPSTREAM_STATES, type UpstreamStatusReading } from '@/lib/flightlog/upstream-status'

const UPSTREAM_STATUS_URL = '/api/upstream-status'

// Throws on any answer other than a well-formed reading, so the caller can show unknown.
export async function fetchUpstreamStatus(): Promise<UpstreamStatusReading> {
  const response = await fetch(UPSTREAM_STATUS_URL, { cache: 'no-store' })
  if (!response.ok) throw new Error(`${UPSTREAM_STATUS_URL} answered ${response.status}`)

  const body: unknown = await response.json()
  if (!isUpstreamStatusReading(body)) throw new Error(`${UPSTREAM_STATUS_URL} answered an unexpected body`)
  return body
}

function isUpstreamStatusReading(body: unknown): body is UpstreamStatusReading {
  if (typeof body !== 'object' || body === null || !('state' in body) || !('lastCheckedAt' in body) || !('serverNowMs' in body)) return false
  const validState = typeof body.state === 'string' && (UPSTREAM_STATES as readonly string[]).includes(body.state)
  const validLastCheckedAt = body.lastCheckedAt === null || typeof body.lastCheckedAt === 'number'
  return validState && validLastCheckedAt && typeof body.serverNowMs === 'number'
}
