import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PilotId } from '@/lib/flightlog/types'
import { renderThenHydrate } from '@/lib/testing/hydrate'
import { PilotVerification, type OwnPilotVerificationState } from './pilot-verification'

vi.mock('./actions', () => ({
  startPilotVerificationAction: vi.fn(),
  confirmPilotVerificationAction: vi.fn(),
}))

const PILOT_ID = 12677 as PilotId
const pendingStatus: OwnPilotVerificationState = {
  kind: 'pending',
  otpExpiresAt: new Date('2026-08-13T10:32:00.000Z'),
  email: 'pilot@example.com',
}
const originalTimeZone = process.env.TZ

beforeEach(() => {
  // Without a faked clock the real one is past the expiry and the pending copy is replaced.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-08-13T10:22:00.000Z'))
})

afterEach(() => {
  vi.useRealTimers()
  if (originalTimeZone === undefined) delete process.env.TZ
  else process.env.TZ = originalTimeZone
})

describe('PilotVerification hydration, pending expiry time', () => {
  it('reports no recoverable error when the server and the browser format the time differently', () => {
    const spy = vi.spyOn(pendingStatus.otpExpiresAt, 'toLocaleTimeString').mockReturnValue('10:32 AM')
    const onRecoverableError = vi.fn()

    const { unmount } = renderThenHydrate(
      <PilotVerification onStatusChanged={vi.fn()} pilotId={PILOT_ID} status={pendingStatus} />,
      {
        beforeHydrate: () => spy.mockReturnValue('12:32'),
        onRecoverableError,
      },
    )

    expect(onRecoverableError).not.toHaveBeenCalled()
    unmount()
    spy.mockRestore()
  })

  it('renders the server time in UTC, then the viewer-local time after hydration', () => {
    process.env.TZ = 'UTC'
    const onRecoverableError = vi.fn()

    const { container, serverMarkup, unmount } = renderThenHydrate(
      <PilotVerification onStatusChanged={vi.fn()} pilotId={PILOT_ID} status={pendingStatus} />,
      {
        beforeHydrate: () => {
          process.env.TZ = 'Europe/Oslo'
        },
        onRecoverableError,
      },
    )

    expect(serverMarkup).toContain('10:32 UTC')
    expect(container.textContent).toMatch(/It expires at 12:32/)
    expect(container.textContent).not.toContain('UTC')
    expect(onRecoverableError).not.toHaveBeenCalled()
    unmount()
  })
})
