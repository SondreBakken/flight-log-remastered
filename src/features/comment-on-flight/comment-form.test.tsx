import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { CommentForm } from './comment-form'
import { renderInErrorBoundary } from '@/lib/testing/error-boundary'

const mockSubmitComment = vi.fn()

vi.mock('./actions', () => ({
  submitComment: (...args: unknown[]) => mockSubmitComment(...args),
}))

function fillAndSubmit(body: string) {
  fireEvent.change(screen.getByLabelText('Add a comment'), { target: { value: body } })
  fireEvent.click(screen.getByRole('button', { name: 'Post comment' }))
}

describe('CommentForm', () => {
  it('binds the given tripId ahead of the prevState/formData pair React supplies', async () => {
    mockSubmitComment.mockResolvedValue({ status: 'success' })

    render(<CommentForm tripId={99} />)
    fillAndSubmit('great flight today')

    await screen.findByRole('button', { name: 'Post comment' })
    expect(mockSubmitComment).toHaveBeenCalledWith(99, { status: 'idle' }, expect.any(FormData))
    const submittedBody = (mockSubmitComment.mock.calls[0][2] as FormData).get('body')
    expect(submittedBody).toBe('great flight today')
  })

  it('shows the inline error message the action returns, without navigating away', async () => {
    mockSubmitComment.mockResolvedValue({
      status: 'error',
      message: "You're posting comments too quickly. Wait a minute and try again.",
    })

    render(<CommentForm tripId={1} />)
    fillAndSubmit('one too many')

    await screen.findByText("You're posting comments too quickly. Wait a minute and try again.")
    expect(screen.getByLabelText('Add a comment')).toBeTruthy()
  })

  it('clears the textarea once the action reports success', async () => {
    let resolveAction!: (state: { status: 'success' }) => void
    mockSubmitComment.mockReturnValue(new Promise((resolve) => (resolveAction = resolve)))

    render(<CommentForm tripId={1} />)
    fillAndSubmit('nice flight')
    await screen.findByRole('button', { name: 'Posting…' })

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(textarea.value).toBe('nice flight')

    resolveAction({ status: 'success' })
    await waitFor(() => expect(textarea.value).toBe(''))
  })

  it('keeps the typed comment in the textarea when the action reports an error', async () => {
    let resolveAction!: (state: { status: 'error'; message: string }) => void
    mockSubmitComment.mockReturnValue(new Promise((resolve) => (resolveAction = resolve)))

    render(<CommentForm tripId={1} />)
    fillAndSubmit('my comment')
    await screen.findByRole('button', { name: 'Posting…' })

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(textarea.value).toBe('my comment')

    resolveAction({ status: 'error', message: 'Something went wrong.' })
    await screen.findByText('Something went wrong.')
    expect(textarea.value).toBe('my comment')
  })

  it('leaves the textarea empty when a success follows an error', async () => {
    let resolveFirst!: (state: { status: 'error'; message: string }) => void
    mockSubmitComment.mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve)))

    render(<CommentForm tripId={1} />)
    fillAndSubmit('x')
    resolveFirst({ status: 'error', message: 'Try again.' })
    await screen.findByText('Try again.')
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(textarea.value).toBe('x')

    let resolveSecond!: (state: { status: 'success' }) => void
    mockSubmitComment.mockReturnValueOnce(new Promise((resolve) => (resolveSecond = resolve)))
    fireEvent.click(screen.getByRole('button', { name: 'Post comment' }))
    await screen.findByRole('button', { name: 'Posting…' })
    resolveSecond({ status: 'success' })
    await waitFor(() => expect(textarea.value).toBe(''))
    expect(screen.queryByText('Try again.')).toBeNull()
  })

  it('shows an inline error and keeps a multi-line comment when the action rejects, then clears on success', async () => {
    mockSubmitComment.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    renderInErrorBoundary(<CommentForm tripId={1} />)
    fillAndSubmit('line one\nline two')

    await screen.findByText('Something went wrong. Try again.')
    expect(screen.queryByText('boundary')).toBeNull()
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(textarea.value).toBe('line one\nline two')

    mockSubmitComment.mockResolvedValueOnce({ status: 'success' })
    fireEvent.click(screen.getByRole('button', { name: 'Post comment' }))
    await waitFor(() => expect(textarea.value).toBe(''))
    expect(screen.queryByText('Something went wrong. Try again.')).toBeNull()
  })

  it('keeps text edited while pending when the action reports an error', async () => {
    let resolveAction!: (state: { status: 'error'; message: string }) => void
    mockSubmitComment.mockReturnValue(new Promise((resolve) => (resolveAction = resolve)))

    render(<CommentForm tripId={1} />)
    fillAndSubmit('first draft')
    await screen.findByRole('button', { name: 'Posting…' })

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    fireEvent.change(textarea, { target: { value: 'first draft, extended' } })

    resolveAction({ status: 'error', message: 'Something went wrong.' })
    await screen.findByText('Something went wrong.')
    expect(textarea.value).toBe('first draft, extended')
  })

  it('keeps text edited while pending when the action reports success', async () => {
    let resolveAction!: (state: { status: 'success' }) => void
    mockSubmitComment.mockReturnValue(new Promise((resolve) => (resolveAction = resolve)))

    render(<CommentForm tripId={1} />)
    fillAndSubmit('first draft')
    await screen.findByRole('button', { name: 'Posting…' })

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    fireEvent.change(textarea, { target: { value: 'first draft, extended' } })

    resolveAction({ status: 'success' })
    await screen.findByRole('button', { name: 'Post comment' })
    expect(textarea.value).toBe('first draft, extended')
  })

  it('disables the submit button while the action is pending', async () => {
    let resolveAction!: (state: { status: 'success' }) => void
    mockSubmitComment.mockReturnValue(new Promise((resolve) => (resolveAction = resolve)))

    render(<CommentForm tripId={1} />)
    fillAndSubmit('slow network')

    expect(await screen.findByRole('button', { name: 'Posting…' })).toHaveProperty('disabled', true)

    resolveAction({ status: 'success' })
    await screen.findByRole('button', { name: 'Post comment' })
  })
})
