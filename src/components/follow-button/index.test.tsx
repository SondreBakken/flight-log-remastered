import { Activity } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { FollowButton } from './index'
import { TakeoffFollowButton } from './takeoff-follow-button'
import { getWatermark, recordSeen } from '@/lib/watermark-store/storage'
import { getSeenTripIds, recordSeenTripIds } from '@/lib/seen-trip-store/storage'
import { renderInErrorBoundary } from '@/lib/testing/error-boundary'

const mockFollowPilotAction = vi.fn()
const mockUnfollowPilotAction = vi.fn()

vi.mock('./actions', () => ({
  followPilotAction: (...args: unknown[]) => mockFollowPilotAction(...args),
  unfollowPilotAction: (...args: unknown[]) => mockUnfollowPilotAction(...args),
}))

const PILOT_ID = 42

// watermark-store/storage.ts and seen-trip-store/storage.ts are module-scope singletons that
// hydrate their in-memory cache from localStorage lazily, on first read, and never re-read after
// that (see storage.ts's own doc comments) — writing to window.localStorage directly, bypassing
// their own recordSeen/recordSeenTripIds, would leave that cache stale and silently invisible to
// clearWatermark/clearSeenTripIds in a later test in this same file. Seeding and reading through
// the real store functions below keeps this test proving the actual integration, not a race
// against Vitest's per-file (not per-test) module caching.
beforeEach(() => {
  window.localStorage.clear()
  mockFollowPilotAction.mockReset()
  mockUnfollowPilotAction.mockReset()
})

describe('FollowButton, signed out', () => {
  it('renders a sign-in prompt instead of a toggle, regardless of isFollowed', () => {
    render(<FollowButton isFollowed={false} isSignedIn={false} pilotId={PILOT_ID} variant="prominent" />)

    expect(screen.getByRole('link', { name: /sign in to follow/i }).getAttribute('href')).toBe('/sign-in')
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('FollowButton, signed in', () => {
  it('renders as followed when isFollowed is true', () => {
    render(<FollowButton isFollowed isSignedIn pilotId={PILOT_ID} variant="prominent" />)

    const button = screen.getByRole<HTMLButtonElement>('button')
    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(button.textContent).toBe('Following')
  })

  it('renders as not followed when isFollowed is false', () => {
    render(<FollowButton isFollowed={false} isSignedIn pilotId={PILOT_ID} variant="prominent" />)

    const button = screen.getByRole<HTMLButtonElement>('button')
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(button.textContent).toBe('Follow')
  })

  it('shows an icon on the button in both followed and unfollowed states', () => {
    const { container: followedContainer } = render(<FollowButton isFollowed isSignedIn pilotId={PILOT_ID} variant="prominent" />)
    expect(followedContainer.querySelector('svg')).toBeTruthy()

    const { container: unfollowedContainer } = render(<FollowButton isFollowed={false} isSignedIn pilotId={PILOT_ID} variant="prominent" />)
    expect(unfollowedContainer.querySelector('svg')).toBeTruthy()
  })

  it('renders the compact variant with its own class set', () => {
    render(<FollowButton isFollowed isSignedIn pilotId={PILOT_ID} variant="compact" />)

    expect(screen.getByRole('button').className).toContain('text-xs')
  })

  it('calls followPilotAction and flips to followed on click, when starting unfollowed', async () => {
    mockFollowPilotAction.mockResolvedValue({ status: 'success' })

    render(<FollowButton isFollowed={false} isSignedIn pilotId={PILOT_ID} variant="prominent" />)
    fireEvent.click(screen.getByRole('button'))

    await screen.findByText('Following')
    expect(mockFollowPilotAction).toHaveBeenCalledWith(PILOT_ID)
    expect(mockUnfollowPilotAction).not.toHaveBeenCalled()
  })

  it('calls unfollowPilotAction and flips to unfollowed on click, when starting followed', async () => {
    mockUnfollowPilotAction.mockResolvedValue({ status: 'success' })

    render(<FollowButton isFollowed isSignedIn pilotId={PILOT_ID} variant="prominent" />)
    fireEvent.click(screen.getByRole('button'))

    await screen.findByText('Follow')
    expect(mockUnfollowPilotAction).toHaveBeenCalledWith(PILOT_ID)
    expect(mockFollowPilotAction).not.toHaveBeenCalled()
  })

  it('shows the inline error and leaves the button unchanged when the action fails', async () => {
    mockFollowPilotAction.mockResolvedValue({ status: 'error', message: 'Something went wrong following this pilot. Try again.' })

    render(<FollowButton isFollowed={false} isSignedIn pilotId={PILOT_ID} variant="prominent" />)
    fireEvent.click(screen.getByRole('button'))

    await screen.findByText('Something went wrong following this pilot. Try again.')
    expect(screen.getByText('Follow')).toBeTruthy()
  })

  it('disables the button while the action is pending', async () => {
    let resolveAction!: (result: { status: 'success' }) => void
    mockFollowPilotAction.mockReturnValue(new Promise((resolve) => (resolveAction = resolve)))

    render(<FollowButton isFollowed={false} isSignedIn pilotId={PILOT_ID} variant="prominent" />)
    fireEvent.click(screen.getByRole('button'))

    expect(screen.getByRole('button')).toHaveProperty('disabled', true)

    resolveAction({ status: 'success' })
    await screen.findByText('Following')
  })

  // Issue #5 (extended by #62 to the seen-trip store), preserved from the localStorage-store
  // era: unfollowing must drop the pilot's watermark AND seen-trip entry so a later refollow
  // shows their whole history as new again, not silently seen. Previously composed inside
  // useFollowPilot's toggle (src/lib/follow-store/use-follow-store.ts, removed by #115); this
  // component is now the only follow-toggling consumer, so it owns that composition directly.
  it('drops the watermark and seen-trip entry only AFTER a confirmed unfollow, not optimistically before it', async () => {
    recordSeen(PILOT_ID, '20260101000000')
    recordSeenTripIds(PILOT_ID, { fetchedTripIds: new Set([1, 2]), renderedTripIds: new Set([1, 2]) })
    let resolveAction!: (result: { status: 'success' }) => void
    mockUnfollowPilotAction.mockReturnValue(new Promise((resolve) => (resolveAction = resolve)))

    render(<FollowButton isFollowed isSignedIn pilotId={PILOT_ID} variant="prominent" />)
    fireEvent.click(screen.getByRole('button'))

    expect(getWatermark(PILOT_ID)).toBe('20260101000000')
    expect(getSeenTripIds(PILOT_ID)).toEqual(new Set([1, 2]))

    resolveAction({ status: 'success' })
    await screen.findByText('Follow')

    expect(getWatermark(PILOT_ID)).toBeNull()
    expect(getSeenTripIds(PILOT_ID)).toBeNull()
  })

  it('does NOT clear the watermark when an unfollow action fails', async () => {
    recordSeen(PILOT_ID, '20260101000000')
    mockUnfollowPilotAction.mockResolvedValue({ status: 'error', message: 'Something went wrong unfollowing this pilot. Try again.' })

    render(<FollowButton isFollowed isSignedIn pilotId={PILOT_ID} variant="prominent" />)
    fireEvent.click(screen.getByRole('button'))

    await screen.findByText('Something went wrong unfollowing this pilot. Try again.')
    expect(getWatermark(PILOT_ID)).toBe('20260101000000')
  })

  it('does NOT touch the watermark or seen-trip entry on follow — only a confirmed unfollow clears either', async () => {
    recordSeen(PILOT_ID, '20260101000000')
    recordSeenTripIds(PILOT_ID, { fetchedTripIds: new Set([1]), renderedTripIds: new Set([1]) })
    mockFollowPilotAction.mockResolvedValue({ status: 'success' })

    render(<FollowButton isFollowed={false} isSignedIn pilotId={PILOT_ID} variant="prominent" />)
    fireEvent.click(screen.getByRole('button'))

    await screen.findByText('Following')
    expect(getWatermark(PILOT_ID)).toBe('20260101000000')
    expect(getSeenTripIds(PILOT_ID)).toEqual(new Set([1]))
  })

  describe('when the action call rejects', () => {
    it('shows the inline error, keeps "Follow" and re-enables the button on a rejected follow', async () => {
      mockFollowPilotAction.mockRejectedValue(new TypeError('Failed to fetch'))

      renderInErrorBoundary(<FollowButton isFollowed={false} isSignedIn pilotId={PILOT_ID} variant="prominent" />)
      fireEvent.click(screen.getByRole('button'))

      await screen.findByText(/something went wrong/i)
      const button = screen.getByRole<HTMLButtonElement>('button')
      expect(button.textContent).toBe('Follow')
      await waitFor(() => expect(button.disabled).toBe(false))
      expect(screen.queryByText('boundary')).toBeNull()
    })

    it('keeps "Following" and the stored watermark and seen trips on a rejected unfollow', async () => {
      recordSeen(PILOT_ID, '20260101000000')
      recordSeenTripIds(PILOT_ID, { fetchedTripIds: new Set([1, 2]), renderedTripIds: new Set([1, 2]) })
      mockUnfollowPilotAction.mockRejectedValue(new TypeError('Failed to fetch'))

      renderInErrorBoundary(<FollowButton isFollowed isSignedIn pilotId={PILOT_ID} variant="prominent" />)
      fireEvent.click(screen.getByRole('button'))

      await screen.findByText(/something went wrong/i)
      expect(screen.getByRole('button').textContent).toBe('Following')
      expect(screen.queryByText('boundary')).toBeNull()
      expect(getWatermark(PILOT_ID)).toBe('20260101000000')
      expect(getSeenTripIds(PILOT_ID)).toEqual(new Set([1, 2]))
    })
  })
})

describe('FollowButton follows the server state', () => {
  const button = () => screen.getByRole<HTMLButtonElement>('button')
  const renderButton = (isFollowed: boolean) => <FollowButton isFollowed={isFollowed} isSignedIn pilotId={PILOT_ID} variant="prominent" />
  const inActivity = (mode: 'visible' | 'hidden', isFollowed: boolean) => <Activity mode={mode}>{renderButton(isFollowed)}</Activity>

  it.each([
    { from: true, to: false, label: 'Follow', pressed: 'false' },
    { from: false, to: true, label: 'Following', pressed: 'true' },
  ])('follows a changed isFollowed prop from $from to $to', ({ from, to, label, pressed }) => {
    const { rerender } = render(renderButton(from))

    rerender(renderButton(to))

    expect(button().textContent).toBe(label)
    expect(button().getAttribute('aria-pressed')).toBe(pressed)
  })

  it('shows the server value after unfollow, then a follow elsewhere, then return (A, B, A)', async () => {
    mockUnfollowPilotAction.mockResolvedValue({ status: 'success' })
    const { rerender } = render(renderButton(true))
    fireEvent.click(button())
    await screen.findByText('Follow')
    await waitFor(() => expect(button().disabled).toBe(false))

    rerender(renderButton(false))
    rerender(renderButton(true))

    expect(button().textContent).toBe('Following')
  })

  it('keeps the toggled label once the button is enabled again and the prop has not changed', async () => {
    mockUnfollowPilotAction.mockResolvedValue({ status: 'success' })
    render(renderButton(true))
    fireEvent.click(button())

    await waitFor(() => expect(button().disabled).toBe(false))

    expect(button().textContent).toBe('Follow')
  })

  it('shows the newest server value when the prop changes while the action is pending and it succeeds', async () => {
    let resolveAction!: (result: { status: 'success' }) => void
    mockFollowPilotAction.mockReturnValue(new Promise((resolve) => (resolveAction = resolve)))
    const { rerender } = render(renderButton(false))
    fireEvent.click(button())

    rerender(renderButton(true))
    resolveAction({ status: 'success' })

    await waitFor(() => expect(button().disabled).toBe(false))
    expect(button().textContent).toBe('Following')
  })

  it('shows the error and the newest server value when the prop changes while the action is pending and it fails', async () => {
    let resolveAction!: (result: { status: 'error'; message: string }) => void
    mockFollowPilotAction.mockReturnValue(new Promise((resolve) => (resolveAction = resolve)))
    const { rerender } = render(renderButton(false))
    fireEvent.click(button())

    rerender(renderButton(true))
    resolveAction({ status: 'error', message: 'nope' })

    await screen.findByText('nope')
    expect(button().textContent).toBe('Following')
  })

  it('keeps the confirmed toggle after an action that finished while the page was hidden, and still clears the stored trips', async () => {
    recordSeen(PILOT_ID, '20260101000000')
    recordSeenTripIds(PILOT_ID, { fetchedTripIds: new Set([1]), renderedTripIds: new Set([1]) })
    let resolveAction!: (result: { status: 'success' }) => void
    mockUnfollowPilotAction.mockReturnValue(new Promise((resolve) => (resolveAction = resolve)))
    const { rerender } = render(inActivity('visible', true))
    fireEvent.click(button())

    rerender(inActivity('hidden', true))
    resolveAction({ status: 'success' })
    await waitFor(() => expect(getWatermark(PILOT_ID)).toBeNull())
    rerender(inActivity('visible', true))

    expect(getSeenTripIds(PILOT_ID)).toBeNull()
    expect(button().textContent).toBe('Follow')
  })

  it('keeps the confirmed toggle after the page was hidden and shown again', async () => {
    mockUnfollowPilotAction.mockResolvedValue({ status: 'success' })
    const { rerender } = render(inActivity('visible', true))
    fireEvent.click(button())
    await screen.findByText('Follow')
    await waitFor(() => expect(button().disabled).toBe(false))

    rerender(inActivity('hidden', true))
    rerender(inActivity('visible', true))

    expect(button().textContent).toBe('Follow')
  })
})

describe('FollowButton shares confirmed toggles by pilot', () => {
  const renderButton = (isFollowed: boolean, pilotId = PILOT_ID) => (
    <FollowButton isFollowed={isFollowed} isSignedIn pilotId={pilotId} variant="prominent" />
  )
  const page = (hiddenIsFollowed: boolean, visibleIsFollowed: boolean, hiddenMode: 'visible' | 'hidden' = 'hidden') => (
    <>
      <Activity mode={hiddenMode}>
        <div data-testid="hidden-page">{renderButton(hiddenIsFollowed)}</div>
      </Activity>
      <div data-testid="visible-page">{renderButton(visibleIsFollowed)}</div>
    </>
  )
  const inPage = (testId: string) => within(screen.getByTestId(testId)).getByRole<HTMLButtonElement>('button')

  it('shows Following on a hidden button for the same pilot once it is revealed', async () => {
    mockFollowPilotAction.mockResolvedValue({ status: 'success' })
    const { rerender } = render(page(false, false))

    fireEvent.click(inPage('visible-page'))
    await waitFor(() => expect(inPage('visible-page').disabled).toBe(false))
    rerender(page(false, false, 'visible'))

    expect(inPage('hidden-page').textContent).toBe('Following')
    expect(inPage('visible-page').textContent).toBe('Following')
  })

  it('shows Following on both buttons for one pilot on one page', async () => {
    mockFollowPilotAction.mockResolvedValue({ status: 'success' })
    render(page(false, false, 'visible'))

    fireEvent.click(inPage('visible-page'))
    await waitFor(() => expect(inPage('visible-page').disabled).toBe(false))

    expect(inPage('hidden-page').textContent).toBe('Following')
  })

  it('shows Follow on the revealed button after an unfollow elsewhere and follows rather than unfollowing again', async () => {
    mockUnfollowPilotAction.mockResolvedValue({ status: 'success' })
    mockFollowPilotAction.mockResolvedValue({ status: 'success' })
    const { rerender } = render(page(true, true))

    fireEvent.click(inPage('visible-page'))
    await waitFor(() => expect(inPage('visible-page').disabled).toBe(false))
    rerender(page(true, true, 'visible'))
    expect(inPage('hidden-page').textContent).toBe('Follow')
    fireEvent.click(inPage('hidden-page'))

    await waitFor(() => expect(mockFollowPilotAction).toHaveBeenCalledWith(PILOT_ID))
    expect(mockUnfollowPilotAction).toHaveBeenCalledTimes(1)
  })

  it('leaves another pilot and a takeoff with the same numeric id untouched', async () => {
    mockFollowPilotAction.mockResolvedValue({ status: 'success' })
    render(
      <>
        <div data-testid="pilot-42">{renderButton(false, 42)}</div>
        <div data-testid="pilot-43">{renderButton(false, 43)}</div>
        <div data-testid="takeoff-42">
          <TakeoffFollowButton countryId={160} isFollowed={false} isSignedIn takeoffId={42} variant="prominent" />
        </div>
      </>,
    )

    fireEvent.click(inPage('pilot-42'))
    await waitFor(() => expect(inPage('pilot-42').disabled).toBe(false))

    expect(inPage('pilot-42').textContent).toBe('Following')
    expect(inPage('pilot-43').textContent).toBe('Follow')
    expect(inPage('takeoff-42').textContent).toBe('Follow')
  })

  it('shows its own isFollowed prop on a button mounted after a confirmed toggle', async () => {
    mockFollowPilotAction.mockResolvedValue({ status: 'success' })
    const { rerender } = render(<div data-testid="first">{renderButton(false)}</div>)
    fireEvent.click(inPage('first'))
    await waitFor(() => expect(inPage('first').disabled).toBe(false))

    rerender(
      <>
        <div data-testid="first">{renderButton(false)}</div>
        <div data-testid="second">{renderButton(false)}</div>
      </>,
    )

    expect(inPage('second').textContent).toBe('Follow')
  })
})
