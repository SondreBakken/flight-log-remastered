import { Activity, type ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SectionErrorBoundary } from './section-error-boundary'

function ThrowingChild(): never {
  throw new Error('boom')
}

describe('SectionErrorBoundary', () => {
  it('renders the given fallback instead of propagating when a child throws during render', () => {
    // React logs the caught error to the console even though the boundary handles it — expected
    // noise for this one assertion, not a real failure.
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <SectionErrorBoundary fallback="Couldn't load followers right now.">
        <ThrowingChild />
      </SectionErrorBoundary>,
    )

    expect(screen.getByText("Couldn't load followers right now.")).toBeTruthy()
    consoleError.mockRestore()
  })

  it('renders a different fallback string for a different caller, without a code change', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <SectionErrorBoundary fallback="Couldn't load flights right now.">
        <ThrowingChild />
      </SectionErrorBoundary>,
    )

    expect(screen.getByText("Couldn't load flights right now.")).toBeTruthy()
    consoleError.mockRestore()
  })

  it('renders the child normally when it does not throw', () => {
    render(
      <SectionErrorBoundary fallback="Couldn't load followers right now.">
        <p>Followers loaded fine</p>
      </SectionErrorBoundary>,
    )

    expect(screen.getByText('Followers loaded fine')).toBeTruthy()
    expect(screen.queryByText("Couldn't load followers right now.")).toBeNull()
  })

  // cacheComponents keeps a left page mounted in a hidden Activity, so the boundary outlives the
  // visit and must recover when fresh children arrive.
  it('recovers when the Activity is hidden and shown again with new healthy children', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fallback = "Couldn't load followers right now."
    const page = (mode: 'visible' | 'hidden', child: ReactElement) => (
      <Activity mode={mode}>
        <SectionErrorBoundary fallback={fallback}>{child}</SectionErrorBoundary>
      </Activity>
    )
    const throwing = <ThrowingChild />

    const { rerender } = render(page('visible', throwing))
    expect(screen.getByText(fallback)).toBeTruthy()

    rerender(page('hidden', throwing))
    rerender(page('visible', <p>Followers loaded fine</p>))

    expect(screen.queryByText(fallback)).toBeNull()
    expect(screen.getByText('Followers loaded fine')).toBeTruthy()
    consoleError.mockRestore()
  })

  it('keeps the fallback and does not retry the child when re-rendered with the identical children', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fallback = "Couldn't load followers right now."
    const attempts = vi.fn()
    function CountingThrower(): never {
      attempts()
      throw new Error('boom')
    }
    const child = <CountingThrower />

    const { rerender } = render(<SectionErrorBoundary fallback={fallback}>{child}</SectionErrorBoundary>)
    const attemptsAfterFirstError = attempts.mock.calls.length
    rerender(<SectionErrorBoundary fallback={fallback}>{child}</SectionErrorBoundary>)

    expect(screen.getByText(fallback)).toBeTruthy()
    expect(attempts).toHaveBeenCalledTimes(attemptsAfterFirstError)
    consoleError.mockRestore()
  })
})
