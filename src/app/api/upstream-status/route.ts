import { connection } from 'next/server'
import type { UpstreamStatusReading } from '@/lib/flightlog/upstream-status'
import { readUpstreamStatus } from '@/lib/flightlog/upstream-status-store'

// Reports what recent gated requests saw of flightlog.org. It reads the in-memory window only
// and never calls flightlog.org itself. connection() keeps Cache Components from prerendering
// it: a build-time file would freeze the state at build.
export async function GET(): Promise<Response> {
  await connection()
  const now = Date.now()
  const reading: UpstreamStatusReading = { ...readUpstreamStatus(now), serverNowMs: now }
  return Response.json(reading, { headers: { 'Cache-Control': 'no-store' } })
}
