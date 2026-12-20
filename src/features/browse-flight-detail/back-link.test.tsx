import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BackLink } from './back-link'

const mockBack = vi.fn()
const mockPush = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: mockBack, push: mockPush }),
}))

function defineNavigation(navigation: object) {
  Object.defineProperty(window, 'navigation', { value: navigation, configurable: true })
}

beforeEach(() => {
  mockBack.mockClear()
  mockPush.mockClear()
})

describe('BackLink', () => {
  // #441: history.length counts cross-origin entries, so a visitor who arrived from another
  // site has length 2 but nothing in-app to go back to. navigation.canGoBack counts same-origin
  // entries only.
  it('goes to "/" when the Navigation API reports no in-app entry before this one', () => {
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(2)
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://www.google.com/')
    defineNavigation({ canGoBack: false, entries: () => [{ index: 0 }], currentEntry: { index: 0 } })
    render(<BackLink />)

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))

    expect(mockPush).toHaveBeenCalledWith('/')
    expect(mockBack).not.toHaveBeenCalled()
  })

  it('goes back when the Navigation API reports an in-app entry before this one', () => {
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(1)
    defineNavigation({ canGoBack: true })
    render(<BackLink />)

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))

    expect(mockBack).toHaveBeenCalledTimes(1)
    expect(mockPush).not.toHaveBeenCalled()
  })

  // #234: a hardcoded href="/" sent every visitor to the "Recent flights" feed regardless of
  // which of the several rows that link here (pilot logbook, takeoff detail, flight feed,
  // account activity, longest flights) they actually came from. router.back() returns to that
  // real origin instead.
  it('goes back in history when there is in-app history to go back to (no Navigation API)', () => {
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(2)
    render(<BackLink />)

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))

    expect(mockBack).toHaveBeenCalledTimes(1)
    expect(mockPush).not.toHaveBeenCalled()
  })

  // A direct load or bookmark has no in-app history to return to — history.back() would either
  // do nothing or leave the app entirely, so this falls back to the recent-flights feed instead.
  it('falls back to "/" when there is no history to go back to', () => {
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(1)
    render(<BackLink />)

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))

    expect(mockPush).toHaveBeenCalledWith('/')
    expect(mockBack).not.toHaveBeenCalled()
  })

  it('shows a leading icon on the back button', () => {
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(2)
    const { container } = render(<BackLink />)

    expect(container.querySelector('svg')).toBeTruthy()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    Reflect.deleteProperty(window, 'navigation')
  })
})
