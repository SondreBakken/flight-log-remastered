import { describe, expect, it, vi } from 'vitest'
import type { ErrorInfo } from 'next/error'
import { fireEvent, render, screen } from '@testing-library/react'
import ErrorPage from './error'

describe('ErrorPage', () => {
  it('shows the error message and an icon-bearing "Try again" button that refetches via retry', () => {
    const reset = vi.fn()
    const retry = vi.fn()
    const nextProps: Omit<ErrorInfo, 'error'> = { reset, retry }
    const { container } = render(<ErrorPage error={new Error('scrape failed')} {...nextProps} />)

    screen.getByRole('heading', { name: 'Could not load this from flightlog.org' })
    screen.getByText('scrape failed')
    expect(container.querySelectorAll('svg').length).toBe(2)

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledTimes(1)
    expect(reset).not.toHaveBeenCalled()
  })
})
