import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ErrorInfo } from 'next/error'
import { fireEvent, render, screen } from '@testing-library/react'
import ErrorPage from './error'

const VISITOR_TEXT = 'This page could not be loaded. flightlog.org may be slow or not answering. Try again in a moment.'

function renderPage(error: Error & { digest?: string }, retry = vi.fn(), reset = vi.fn()) {
  const nextProps: Omit<ErrorInfo, 'error'> = { reset, retry }
  return render(<ErrorPage error={error} {...nextProps} />)
}

function errorWithDigest(message: string, digest: string | undefined) {
  return Object.assign(new Error(message), { digest })
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('ErrorPage', () => {
  it.each(['production', 'test'])('shows only the visitor text, never error.message, when NODE_ENV is %s', (mode) => {
    vi.stubEnv('NODE_ENV', mode)
    for (const digest of ['1562932340', undefined]) {
      const { unmount } = renderPage(errorWithDigest('Minified React error #441', digest))
      screen.getByText(VISITOR_TEXT)
      expect(screen.queryByText(/Minified React error/)).toBeNull()
      unmount()
    }
  })

  it('shows error.message verbatim and not the visitor text in development', () => {
    vi.stubEnv('NODE_ENV', 'development')
    renderPage(new Error('scrape failed'))
    screen.getByText('scrape failed')
    expect(screen.queryByText(VISITOR_TEXT)).toBeNull()
  })

  it.each(['production', 'development'])('renders the heading "Something went wrong" when NODE_ENV is %s', (mode) => {
    vi.stubEnv('NODE_ENV', mode)
    renderPage(new Error('scrape failed'))
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Something went wrong')
  })

  it.each(['production', 'development'])('shows the error code for a digest when NODE_ENV is %s', (mode) => {
    vi.stubEnv('NODE_ENV', mode)
    renderPage(errorWithDigest('boom', '1562932340'))
    const previousText = mode === 'development' ? 'boom' : VISITOR_TEXT
    expect(screen.getByText('Error code: 1562932340').previousElementSibling?.textContent).toBe(previousText)
  })

  it.each([undefined, ''])('shows no error code for digest %j', (digest) => {
    renderPage(errorWithDigest('boom', digest))
    expect(screen.queryByText(/Error code/)).toBeNull()
  })

  it('has an icon-bearing "Try again" button that refetches via retry', () => {
    const reset = vi.fn()
    const retry = vi.fn()
    const { container } = renderPage(new Error('scrape failed'), retry, reset)

    expect(container.querySelectorAll('svg').length).toBe(2)

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledTimes(1)
    expect(reset).not.toHaveBeenCalled()
  })
})
