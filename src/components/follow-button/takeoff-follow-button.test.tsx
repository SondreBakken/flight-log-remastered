import { Activity } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { TakeoffFollowButton } from './takeoff-follow-button'
import { getWatermark, recordSeen } from '@/lib/watermark-store/storage'
import { getSeenTripIds, recordSeenTripIds } from '@/lib/seen-trip-store/storage'
import { renderInErrorBoundary } from '@/lib/testing/error-boundary'

const mockFollowTakeoffAction = vi.fn()
const mockUnfollowTakeoffAction = vi.fn()

vi.mock('./actions', () => ({
  followTakeoffAction: (...args: unknown[]) => mockFollowTakeoffAction(...args),
  unfollowTakeoffAction: (...args: unknown[]) => mockUnfollowTakeoffAction(...args),
}))

const TAKEOFF = { countryId: 160, takeoffId: 133 }
const PILOT_ID = 42

beforeEach(() => {
  window.localStorage.clear()
  mockFollowTakeoffAction.mockReset()
  mockUnfollowTakeoffAction.mockReset()
})

describe('TakeoffFollowButton, signed out', () => {
  it('renders a sign-in link to /sign-in instead of a toggle', () => {
    render(<TakeoffFollowButton {...TAKEOFF} isFollowed={false} isSignedIn={false} />)

    expect(screen.getByRole('link', { name: /sign in to follow/i }).getAttribute('href')).toBe('/sign-in')
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('TakeoffFollowButton, signed in', () => {
  it('renders Following when isFollowed and Follow when not', () => {
    const { unmount } = render(<TakeoffFollowButton {...TAKEOFF} isFollowed isSignedIn />)
    expect(screen.getByRole('button').textContent).toBe('Following')
    expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe('true')
    unmount()

    render(<TakeoffFollowButton {...TAKEOFF} isFollowed={false} isSignedIn />)
    expect(screen.getByRole('button').textContent).toBe('Follow')
  })

  it('calls followTakeoffAction with the takeoff ref and flips to Following', async () => {
    mockFollowTakeoffAction.mockResolvedValue({ status: 'success' })

    render(<TakeoffFollowButton {...TAKEOFF} isFollowed={false} isSignedIn />)
    fireEvent.click(screen.getByRole('button'))

    await screen.findByText('Following')
    expect(mockFollowTakeoffAction).toHaveBeenCalledWith(TAKEOFF)
    expect(mockUnfollowTakeoffAction).not.toHaveBeenCalled()
  })

  it('calls unfollowTakeoffAction and flips back to Follow', async () => {
    mockUnfollowTakeoffAction.mockResolvedValue({ status: 'success' })

    render(<TakeoffFollowButton {...TAKEOFF} isFollowed isSignedIn />)
    fireEvent.click(screen.getByRole('button'))

    await screen.findByText('Follow')
    expect(mockUnfollowTakeoffAction).toHaveBeenCalledWith(TAKEOFF)
  })

  it('shows the error and keeps the state when the action fails', async () => {
    mockFollowTakeoffAction.mockResolvedValue({ status: 'error', message: 'nope' })

    render(<TakeoffFollowButton {...TAKEOFF} isFollowed={false} isSignedIn />)
    fireEvent.click(screen.getByRole('button'))

    await screen.findByText('nope')
    expect(screen.getByRole('button').textContent).toBe('Follow')
  })

  it('clears no pilot watermark or seen-trip state on unfollow', async () => {
    recordSeen(PILOT_ID, '20260101000000')
    recordSeenTripIds(PILOT_ID, { fetchedTripIds: new Set([1, 2]), renderedTripIds: new Set([1, 2]) })
    mockUnfollowTakeoffAction.mockResolvedValue({ status: 'success' })

    render(<TakeoffFollowButton {...TAKEOFF} isFollowed isSignedIn />)
    fireEvent.click(screen.getByRole('button'))

    await screen.findByText('Follow')
    expect(getWatermark(PILOT_ID)).toBe('20260101000000')
    expect(getSeenTripIds(PILOT_ID)).toEqual(new Set([1, 2]))
  })
})

describe('TakeoffFollowButton variant and onChange', () => {
  it('defaults to the prominent size', () => {
    render(<TakeoffFollowButton {...TAKEOFF} isFollowed={false} isSignedIn />)

    expect(screen.getByRole('button').className).toContain('px-3 py-1.5 text-sm')
  })

  it('renders the compact size when asked', () => {
    render(<TakeoffFollowButton {...TAKEOFF} isFollowed={false} isSignedIn variant="compact" />)

    const { className } = screen.getByRole('button')
    expect(className).toContain('px-2 py-0.5 text-xs')
    expect(className).not.toContain('px-3 py-1.5')
  })

  it('calls onChange with the new state after a successful follow and unfollow', async () => {
    mockFollowTakeoffAction.mockResolvedValue({ status: 'success' })
    mockUnfollowTakeoffAction.mockResolvedValue({ status: 'success' })
    const onChange = vi.fn()

    render(<TakeoffFollowButton {...TAKEOFF} isFollowed={false} isSignedIn onChange={onChange} />)
    fireEvent.click(screen.getByRole('button'))
    await screen.findByText('Following')
    expect(onChange).toHaveBeenLastCalledWith(true)

    // The new label can render before the transition ends, while the button is still disabled and ignores clicks.
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button').disabled).toBe(false))
    fireEvent.click(screen.getByRole('button'))
    await screen.findByText('Follow')
    expect(onChange).toHaveBeenLastCalledWith(false)
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('does not call onChange when the action fails', async () => {
    mockFollowTakeoffAction.mockResolvedValue({ status: 'error', message: 'nope' })
    const onChange = vi.fn()

    render(<TakeoffFollowButton {...TAKEOFF} isFollowed={false} isSignedIn onChange={onChange} />)
    fireEvent.click(screen.getByRole('button'))

    await screen.findByText('nope')
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('TakeoffFollowButton, when the action call rejects', () => {
  it.each([
    { name: 'follow', isFollowed: false, label: 'Follow', mock: mockFollowTakeoffAction },
    { name: 'unfollow', isFollowed: true, label: 'Following', mock: mockUnfollowTakeoffAction },
  ])('shows the inline error and keeps "$label" on a rejected $name', async ({ isFollowed, label, mock }) => {
    mock.mockRejectedValue(new TypeError('Failed to fetch'))
    const onChange = vi.fn()

    renderInErrorBoundary(<TakeoffFollowButton {...TAKEOFF} isFollowed={isFollowed} isSignedIn onChange={onChange} />)
    fireEvent.click(screen.getByRole('button'))

    await screen.findByText(/something went wrong/i)
    const button = screen.getByRole<HTMLButtonElement>('button')
    expect(button.textContent).toBe(label)
    await waitFor(() => expect(button.disabled).toBe(false))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.queryByText('boundary')).toBeNull()
  })

  it('catches only the action call: an onChange that throws after a successful follow reaches the boundary', async () => {
    mockFollowTakeoffAction.mockResolvedValue({ status: 'success' })
    const onChange = vi.fn(() => {
      throw new Error('parent blew up')
    })
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      renderInErrorBoundary(<TakeoffFollowButton {...TAKEOFF} isFollowed={false} isSignedIn onChange={onChange} />)
      fireEvent.click(screen.getByRole('button'))

      await screen.findByText('boundary')
      expect(screen.queryByText(/something went wrong/i)).toBeNull()
    } finally {
      consoleError.mockRestore()
    }
  })
})

describe('TakeoffFollowButton follows the server state', () => {
  const button = () => screen.getByRole<HTMLButtonElement>('button')
  const renderButton = (isFollowed: boolean, onChange?: (followed: boolean) => void) => (
    <TakeoffFollowButton {...TAKEOFF} isFollowed={isFollowed} isSignedIn onChange={onChange} />
  )
  const inActivity = (mode: 'visible' | 'hidden', isFollowed: boolean, onChange?: (followed: boolean) => void) => (
    <Activity mode={mode}>{renderButton(isFollowed, onChange)}</Activity>
  )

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
    mockUnfollowTakeoffAction.mockResolvedValue({ status: 'success' })
    const { rerender } = render(renderButton(true))
    fireEvent.click(button())
    await screen.findByText('Follow')
    await waitFor(() => expect(button().disabled).toBe(false))

    rerender(renderButton(false))
    rerender(renderButton(true))

    expect(button().textContent).toBe('Following')
  })

  it('keeps the toggled label once the button is enabled again and the prop has not changed', async () => {
    mockUnfollowTakeoffAction.mockResolvedValue({ status: 'success' })
    render(renderButton(true))
    fireEvent.click(button())

    await waitFor(() => expect(button().disabled).toBe(false))

    expect(button().textContent).toBe('Follow')
  })

  it('shows the newest server value when the prop changes while the action is pending and it succeeds', async () => {
    let resolveAction!: (result: { status: 'success' }) => void
    mockFollowTakeoffAction.mockReturnValue(new Promise((resolve) => (resolveAction = resolve)))
    const { rerender } = render(renderButton(false))
    fireEvent.click(button())

    rerender(renderButton(true))
    resolveAction({ status: 'success' })

    await waitFor(() => expect(button().disabled).toBe(false))
    expect(button().textContent).toBe('Following')
  })

  it('shows the error and the newest server value when the prop changes while the action is pending and it fails', async () => {
    let resolveAction!: (result: { status: 'error'; message: string }) => void
    mockFollowTakeoffAction.mockReturnValue(new Promise((resolve) => (resolveAction = resolve)))
    const { rerender } = render(renderButton(false))
    fireEvent.click(button())

    rerender(renderButton(true))
    resolveAction({ status: 'error', message: 'nope' })

    await screen.findByText('nope')
    expect(button().textContent).toBe('Following')
  })

  it('keeps a toggle confirmed while hidden, and still calls onChange', async () => {
    const onChange = vi.fn()
    let resolveAction!: (result: { status: 'success' }) => void
    mockUnfollowTakeoffAction.mockReturnValue(new Promise((resolve) => (resolveAction = resolve)))
    const { rerender } = render(inActivity('visible', true, onChange))
    fireEvent.click(button())

    rerender(inActivity('hidden', true, onChange))
    resolveAction({ status: 'success' })
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(false))
    rerender(inActivity('visible', true, onChange))

    expect(button().textContent).toBe('Follow')
  })

  it('keeps a toggle confirmed before the page was hidden', async () => {
    mockUnfollowTakeoffAction.mockResolvedValue({ status: 'success' })
    const { rerender } = render(inActivity('visible', true))
    fireEvent.click(button())
    await screen.findByText('Follow')
    await waitFor(() => expect(button().disabled).toBe(false))

    rerender(inActivity('hidden', true))
    rerender(inActivity('visible', true))

    expect(button().textContent).toBe('Follow')
  })

  it('shows a follow made by another instance with the same key once the hidden page is revealed', async () => {
    mockFollowTakeoffAction.mockResolvedValue({ status: 'success' })
    const labels = () => screen.getAllByRole('button').map((b) => b.textContent)
    const pair = (mode: 'visible' | 'hidden') => (
      <>
        <TakeoffFollowButton {...TAKEOFF} isFollowed={false} isSignedIn />
        <Activity mode={mode}>
          <TakeoffFollowButton {...TAKEOFF} isFollowed={false} isSignedIn />
        </Activity>
      </>
    )
    const { rerender } = render(pair('hidden'))
    fireEvent.click(screen.getAllByRole('button')[0])
    await waitFor(() => expect(labels()).toEqual(['Following']))

    rerender(pair('visible'))

    expect(labels()).toEqual(['Following', 'Following'])
  })
})

describe('TakeoffFollowButton shares confirmed toggles by takeoff', () => {
  const labels = () => screen.getAllByRole('button').map((b) => b.textContent)

  it('shows a follow on every mounted button for the same takeoff', async () => {
    mockFollowTakeoffAction.mockResolvedValue({ status: 'success' })
    render(
      <>
        <TakeoffFollowButton {...TAKEOFF} isFollowed={false} isSignedIn />
        <TakeoffFollowButton {...TAKEOFF} isFollowed={false} isSignedIn />
      </>,
    )

    fireEvent.click(screen.getAllByRole('button')[0])

    await waitFor(() => expect(labels()).toEqual(['Following', 'Following']))
  })

  it('lets a hidden detail button unfollow after the list row followed, without a second follow', async () => {
    mockFollowTakeoffAction.mockResolvedValue({ status: 'success' })
    mockUnfollowTakeoffAction.mockResolvedValue({ status: 'success' })
    function Page({ detailMode, rowFollowed }: { detailMode: 'visible' | 'hidden'; rowFollowed: boolean }) {
      return (
        <>
          <TakeoffFollowButton {...TAKEOFF} isFollowed={rowFollowed} isSignedIn variant="compact" onChange={() => {}} />
          <Activity mode={detailMode}>
            <TakeoffFollowButton {...TAKEOFF} isFollowed={false} isSignedIn />
          </Activity>
        </>
      )
    }
    const { rerender } = render(<Page detailMode="hidden" rowFollowed={false} />)
    fireEvent.click(screen.getAllByRole('button')[0])
    await waitFor(() => expect(labels()[0]).toBe('Following'))
    rerender(<Page detailMode="hidden" rowFollowed />)

    rerender(<Page detailMode="visible" rowFollowed />)
    await waitFor(() => expect(labels()).toEqual(['Following', 'Following']))
    await waitFor(() => expect(screen.getAllByRole<HTMLButtonElement>('button')[1].disabled).toBe(false))
    fireEvent.click(screen.getAllByRole('button')[1])

    await waitFor(() => expect(mockUnfollowTakeoffAction).toHaveBeenCalledWith(TAKEOFF))
    expect(mockFollowTakeoffAction).toHaveBeenCalledTimes(1)
  })

  it('leaves buttons for the same takeoff id in another country, and other takeoffs, untouched', async () => {
    mockFollowTakeoffAction.mockResolvedValue({ status: 'success' })
    render(
      <>
        <TakeoffFollowButton {...TAKEOFF} isFollowed={false} isSignedIn />
        <TakeoffFollowButton countryId={203} takeoffId={133} isFollowed={false} isSignedIn />
        <TakeoffFollowButton countryId={160} takeoffId={134} isFollowed={false} isSignedIn />
      </>,
    )

    fireEvent.click(screen.getAllByRole('button')[0])

    await waitFor(() => expect(labels()[0]).toBe('Following'))
    expect(labels()).toEqual(['Following', 'Follow', 'Follow'])
  })

  it('shows its own isFollowed prop on a button mounted after a confirmed toggle', async () => {
    mockUnfollowTakeoffAction.mockResolvedValue({ status: 'success' })
    const first = render(<TakeoffFollowButton {...TAKEOFF} isFollowed isSignedIn />)
    fireEvent.click(screen.getByRole('button'))
    await screen.findByText('Follow')
    first.unmount()

    render(<TakeoffFollowButton {...TAKEOFF} isFollowed isSignedIn />)

    expect(screen.getByRole('button').textContent).toBe('Following')
  })
})
