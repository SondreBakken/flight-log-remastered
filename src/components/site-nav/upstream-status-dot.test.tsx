import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { UpstreamState } from '@/lib/flightlog/upstream-status'
import UpstreamStatusDot from './upstream-status-dot'

// A fresh Response per call: a body can be read once, so a shared one would fail the second fetch.
function answerWith(body: unknown, status = 200) {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response(JSON.stringify(body), { status })))
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const SERVER_NOW = 1_800_000_000_000

const COLORS: ReadonlyArray<[UpstreamState, string, string]> = [
  ['up', 'bg-green-500', 'flightlog.org is up'],
  ['slow', 'bg-amber-500', 'flightlog.org is slow'],
  ['down', 'bg-red-500', 'flightlog.org is down'],
  ['unknown', 'bg-gray-400', 'flightlog.org status unknown'],
]

describe('UpstreamStatusDot', () => {
  it.each(COLORS)('shows %s as %s with the state in words', async (state, colorClass, words) => {
    answerWith({ state, lastCheckedAt: null, serverNowMs: SERVER_NOW })
    render(<UpstreamStatusDot />)

    await waitFor(() => expect(screen.getByTestId('upstream-status-dot').className).toContain(colorClass))
    expect(screen.getByRole('button').getAttribute('aria-label')).toContain(words)
  })

  it('shows the state and last checked text on hover, and hides it on leave', async () => {
    answerWith({ state: 'up', lastCheckedAt: SERVER_NOW - 5 * 60_000, serverNowMs: SERVER_NOW })
    render(<UpstreamStatusDot />)
    const button = screen.getByRole('button')
    expect(button.getAttribute('aria-expanded')).toBe('false')

    fireEvent.mouseEnter(button)

    expect(button.getAttribute('aria-expanded')).toBe('true')
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('flightlog.org is up, last checked 5 min ago'))
    fireEvent.mouseLeave(button)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it.each([
    ['ahead', 3_600_000, 30_000, 'less than 1 min'],
    ['behind', -3_600_000, 300_000, '5 min'],
  ])('measures the age on the server clock when the device clock is 1 h %s', async (_name, skewMs, ageMs, expectedAge) => {
    vi.spyOn(Date, 'now').mockReturnValue(SERVER_NOW + skewMs)
    answerWith({ state: 'up', lastCheckedAt: SERVER_NOW - ageMs, serverNowMs: SERVER_NOW })
    render(<UpstreamStatusDot />)

    fireEvent.mouseEnter(screen.getByRole('button'))

    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(`flightlog.org is up, last checked ${expectedAge} ago`))
  })

  it('opens on focus', () => {
    answerWith({ state: 'unknown', lastCheckedAt: null, serverNowMs: SERVER_NOW })
    render(<UpstreamStatusDot />)
    const button = screen.getByRole('button')

    fireEvent.focus(button)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    fireEvent.blur(button)
    expect(button.getAttribute('aria-expanded')).toBe('false')
  })

  it('opens on a tap with no prior hover', () => {
    answerWith({ state: 'unknown', lastCheckedAt: null, serverNowMs: SERVER_NOW })
    render(<UpstreamStatusDot />)
    const button = screen.getByRole('button')

    fireEvent.click(button)

    expect(button.getAttribute('aria-expanded')).toBe('true')
  })

  it('stays open when a real click follows mouseenter and focus', () => {
    answerWith({ state: 'unknown', lastCheckedAt: null, serverNowMs: SERVER_NOW })
    render(<UpstreamStatusDot />)
    const button = screen.getByRole('button')

    fireEvent.mouseEnter(button)
    fireEvent.focus(button)
    fireEvent.click(button)

    expect(button.getAttribute('aria-expanded')).toBe('true')
  })

  it('says no recent requests for an unknown state with a null lastCheckedAt', async () => {
    answerWith({ state: 'unknown', lastCheckedAt: null, serverNowMs: SERVER_NOW })
    render(<UpstreamStatusDot />)
    fireEvent.focus(screen.getByRole('button'))

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('no recent requests'))
  })

  it('renders unknown when the fetch fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ state: 'up', lastCheckedAt: null, serverNowMs: SERVER_NOW }), { status: 200 }))
        .mockResolvedValue(new Response(JSON.stringify({ error: 'x' }), { status: 500 })),
    )
    render(<UpstreamStatusDot />)
    await waitFor(() => expect(screen.getByTestId('upstream-status-dot').className).toContain('bg-green-500'))

    fireEvent.mouseEnter(screen.getByRole('button'))

    await waitFor(() => expect(screen.getByTestId('upstream-status-dot').className).toContain('bg-gray-400'))
    expect(console.error).toHaveBeenCalled()
  })

  it('refetches on hover', async () => {
    answerWith({ state: 'up', lastCheckedAt: null, serverNowMs: SERVER_NOW })
    render(<UpstreamStatusDot />)
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))

    fireEvent.mouseEnter(screen.getByRole('button'))

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  })

  it('ignores an older response that resolves after a newer one', async () => {
    let resolveOlder: (response: Response) => void = () => undefined
    const pending = new Promise<Response>((resolve) => {
      resolveOlder = resolve
    })
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockReturnValueOnce(pending)
        .mockResolvedValueOnce(new Response(JSON.stringify({ state: 'up', lastCheckedAt: null, serverNowMs: SERVER_NOW }), { status: 200 })),
    )
    render(<UpstreamStatusDot />)
    fireEvent.mouseEnter(screen.getByRole('button'))
    await waitFor(() => expect(screen.getByTestId('upstream-status-dot').className).toContain('bg-green-500'))

    await act(async () => {
      resolveOlder(new Response(JSON.stringify({ state: 'down', lastCheckedAt: null, serverNowMs: SERVER_NOW }), { status: 200 }))
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(screen.getByTestId('upstream-status-dot').className).toContain('bg-green-500')
  })

  it('ignores an older failure that settles after a newer success', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    let rejectOlder: (error: Error) => void = () => undefined
    const pending = new Promise<Response>((_resolve, reject) => {
      rejectOlder = reject
    })
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockReturnValueOnce(pending)
        .mockResolvedValueOnce(new Response(JSON.stringify({ state: 'up', lastCheckedAt: null, serverNowMs: SERVER_NOW }), { status: 200 })),
    )
    render(<UpstreamStatusDot />)
    fireEvent.mouseEnter(screen.getByRole('button'))
    await waitFor(() => expect(screen.getByTestId('upstream-status-dot').className).toContain('bg-green-500'))

    await act(async () => {
      rejectOlder(new Error('late'))
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(screen.getByTestId('upstream-status-dot').className).toContain('bg-green-500')
  })
})
