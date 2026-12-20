import { afterEach, describe, expect, it, vi } from 'vitest'

// config.ts imports 'server-only', which throws on plain import outside a react-server bundling
// context — mock it (same convention as send-verification-email.test.ts).
vi.mock('server-only', () => ({}))

// DEFAULT_PILOT_ID is frozen at module load, so each case re-imports the module under its env.
async function importDefaultPilotId(env: string | undefined): Promise<number> {
  vi.stubEnv('FLIGHTLOG_PILOT_ID', env)
  vi.resetModules()
  return (await import('./config')).DEFAULT_PILOT_ID
}

describe('DEFAULT_PILOT_ID', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it.each([undefined, '', 'abc', '0', '-5', '1.5'])(
    'falls back to 12677 when FLIGHTLOG_PILOT_ID is %j',
    async (env) => {
      expect(await importDefaultPilotId(env)).toBe(12677)
    },
  )

  it('uses FLIGHTLOG_PILOT_ID when it is a valid pilot id', async () => {
    expect(await importDefaultPilotId('900024')).toBe(900024)
  })
})
