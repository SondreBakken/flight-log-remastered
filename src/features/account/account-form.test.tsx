import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AccountForm } from './account-form'
import { renderInErrorBoundary } from '@/lib/testing/error-boundary'

const mockSaveDisplayName = vi.fn()

vi.mock('./actions', () => ({
  saveDisplayName: (...args: unknown[]) => mockSaveDisplayName(...args),
}))

const EDIT_NAME = 'Edit display name'

beforeEach(() => {
  mockSaveDisplayName.mockReset()
})

describe('AccountForm text view', () => {
  it('shows a saved name as text with a pencil, and no input or Save button', () => {
    render(<AccountForm initialDisplayName="Alex" />)

    expect(screen.getByText('Alex')).toBeTruthy()
    expect(screen.getByRole('button', { name: EDIT_NAME }).getAttribute('type')).toBe('button')
    expect(screen.queryByLabelText('Display name')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })

  it('opens the form prefilled with the current name when the pencil is clicked', () => {
    render(<AccountForm initialDisplayName="Alex" />)

    fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))

    expect(screen.getByLabelText('Display name')).toHaveProperty('value', 'Alex')
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy()
  })

  it.each([null, '', '   '])('shows the form directly, with no pencil, for the blank name %j', (name) => {
    render(<AccountForm initialDisplayName={name} />)

    expect(screen.getByLabelText('Display name')).toHaveProperty('value', name ?? '')
    expect(screen.queryByRole('button', { name: EDIT_NAME })).toBeNull()
  })

  it('shows the disabled form and notice, with no text or pencil, when the load failed', () => {
    render(<AccountForm displayNameLoadFailed initialDisplayName="Alex" />)

    expect(screen.getByLabelText('Display name')).toHaveProperty('disabled', true)
    expect(screen.getByText(/Couldn't load your current display name/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: EDIT_NAME })).toBeNull()
    expect(screen.queryByText('Alex')).toBeNull()
  })
})

describe('AccountForm saving', () => {
  it('closes the form, shows Saved., and calls onSaved once after a successful save, then shows the refreshed name', async () => {
    mockSaveDisplayName.mockResolvedValue({ status: 'success' })
    const onSaved = vi.fn()
    const { rerender } = render(<AccountForm initialDisplayName="Alex" onSaved={onSaved} />)

    fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Sam' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await screen.findByText('Saved.')
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(screen.queryByLabelText('Display name')).toBeNull()

    rerender(<AccountForm initialDisplayName="Sam" onSaved={onSaved} />)
    expect(screen.getByText('Sam')).toBeTruthy()
    expect(onSaved).toHaveBeenCalledTimes(1)
  })

  it('hides Saved. while the form is reopened', async () => {
    mockSaveDisplayName.mockResolvedValue({ status: 'success' })
    render(<AccountForm initialDisplayName="Alex" />)

    fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')

    fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))
    expect(screen.queryByText('Saved.')).toBeNull()
    expect(screen.getByLabelText('Display name')).toBeTruthy()
  })

  it('keeps the form open with the message and does not call onSaved when the save errors', async () => {
    mockSaveDisplayName.mockResolvedValue({ status: 'error', message: 'Too long.' })
    const onSaved = vi.fn()
    render(<AccountForm initialDisplayName="Alex" onSaved={onSaved} />)

    fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await screen.findByText('Too long.')
    expect(screen.getByLabelText('Display name')).toBeTruthy()
    expect(onSaved).not.toHaveBeenCalled()
  })
})

describe('AccountForm failed submits', () => {
  it('shows an inline error, keeps the typed name and re-enables Save when the action rejects', async () => {
    mockSaveDisplayName.mockRejectedValue(new TypeError('Failed to fetch'))
    const onSaved = vi.fn()
    renderInErrorBoundary(<AccountForm initialDisplayName="Alex" onSaved={onSaved} />)

    fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Sam' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await screen.findByText('Something went wrong. Try again.')
    expect(screen.queryByText('boundary')).toBeNull()
    expect(screen.getByLabelText('Display name')).toHaveProperty('value', 'Sam')
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', false)
    expect(onSaved).not.toHaveBeenCalled()
  })

  it.each(['Sam', 'Sam Jones the Third', 'x'.repeat(300), ''])(
    'keeps the typed name %j when the action returns an error, and calls the action once',
    async (typed) => {
      mockSaveDisplayName.mockResolvedValue({ status: 'error', message: 'Too long.' })
      render(<AccountForm initialDisplayName="Alex" />)

      fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))
      fireEvent.change(screen.getByLabelText('Display name'), { target: { value: typed } })
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))

      await screen.findByText('Too long.')
      expect(screen.getByLabelText('Display name')).toHaveProperty('value', typed)
      expect(mockSaveDisplayName).toHaveBeenCalledTimes(1)
    },
  )
})

describe('AccountForm focus', () => {
  it('focuses the input when the pencil opens the form', () => {
    render(<AccountForm initialDisplayName="Alex" />)

    fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))

    expect(document.activeElement).toBe(screen.getByLabelText('Display name'))
  })

  it('does not steal focus when the form is shown on first mount', () => {
    render(<AccountForm initialDisplayName={null} />)

    expect(document.activeElement).toBe(document.body)
  })

  it.each([null, '   '])('moves focus into the form when a refresh blanks the name to %j under the focused pencil', (blank) => {
    const { rerender } = render(<AccountForm initialDisplayName="Alex" />)
    screen.getByRole('button', { name: EDIT_NAME }).focus()

    rerender(<AccountForm initialDisplayName={blank} />)

    expect(document.activeElement).toBe(screen.getByLabelText('Display name'))
  })

  it('leaves focus on a sibling input when a refresh blanks the name', () => {
    const view = (name: string | null) => (
      <>
        <AccountForm initialDisplayName={name} />
        <input aria-label="other field" />
      </>
    )
    const { rerender } = render(view('Alex'))
    screen.getByLabelText('other field').focus()

    rerender(view(null))

    expect(document.activeElement).toBe(screen.getByLabelText('other field'))
  })

  it('returns focus to the pencil when a first save closes a form that opened on mount', async () => {
    mockSaveDisplayName.mockResolvedValue({ status: 'success' })
    const { rerender } = render(<AccountForm initialDisplayName={null} />)

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Alex' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(mockSaveDisplayName).toHaveBeenCalled())
    rerender(<AccountForm initialDisplayName="Alex" />)

    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: EDIT_NAME })))
  })

  it('returns focus to the pencil after a successful save closes the form', async () => {
    mockSaveDisplayName.mockResolvedValue({ status: 'success' })
    render(<AccountForm initialDisplayName="Alex" />)

    fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: EDIT_NAME })))
  })

  it('leaves focus alone when the save errors', async () => {
    mockSaveDisplayName.mockResolvedValue({ status: 'error', message: 'Too long.' })
    render(<AccountForm initialDisplayName="Alex" />)

    fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))
    const save = screen.getByRole('button', { name: 'Save' })
    save.focus()
    fireEvent.click(save)

    await screen.findByText('Too long.')
    expect(document.activeElement).toBe(save)
  })
})

describe('AccountForm refresh race', () => {
  async function saveSam(rerenderable: ReturnType<typeof render>) {
    fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Sam' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    return rerenderable
  }

  it('shows the saved name before the refresh lands, prefills a reopen with it, and keeps newer text when the refresh arrives', async () => {
    mockSaveDisplayName.mockResolvedValue({ status: 'success' })
    const view = render(<AccountForm initialDisplayName="Alex" />)
    await saveSam(view)

    expect(screen.getByText('Sam')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))
    expect(screen.getByLabelText('Display name')).toHaveProperty('value', 'Sam')
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Samuel' } })

    view.rerender(<AccountForm initialDisplayName="Sam" />)

    expect(screen.getByLabelText('Display name')).toHaveProperty('value', 'Samuel')
  })

  it.each(['Samuel', '', 'Sam Jones the Third'])(
    'keeps the typed %j and its focus when the prop changes while the form is open with no prior save',
    (typed) => {
      const { rerender } = render(<AccountForm initialDisplayName="Alex" />)
      fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))
      fireEvent.change(screen.getByLabelText('Display name'), { target: { value: typed } })

      rerender(<AccountForm initialDisplayName="Sam" />)

      const input = screen.getByLabelText('Display name')
      expect(input).toHaveProperty('value', typed)
      expect(document.activeElement).toBe(input)
    },
  )

  it('shows the next prop once it differs from the one the save was made over', async () => {
    mockSaveDisplayName.mockResolvedValue({ status: 'success' })
    const view = render(<AccountForm initialDisplayName="Alex" />)
    await saveSam(view)

    view.rerender(<AccountForm initialDisplayName="Sam" />)
    view.rerender(<AccountForm initialDisplayName="Alex" />)

    expect(screen.getByText('Alex')).toBeTruthy()
    expect(screen.queryByText('Sam')).toBeNull()
  })

  it('reopens with the trimmed name once a padded save changes nothing on the server', async () => {
    mockSaveDisplayName.mockResolvedValue({ status: 'success' })
    const view = render(<AccountForm initialDisplayName="Alex" />)

    fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: '  Alex  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    view.rerender(<AccountForm initialDisplayName="Alex" />)
    fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))

    expect(screen.getByLabelText('Display name')).toHaveProperty('value', 'Alex')
  })

  it('reopens with the trimmed name before the refresh lands, keeping inner spaces', async () => {
    mockSaveDisplayName.mockResolvedValue({ status: 'success' })
    render(<AccountForm initialDisplayName="Alex" />)

    fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: '  Sam Jones  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))

    expect(screen.getByLabelText('Display name')).toHaveProperty('value', 'Sam Jones')
  })

  it('keeps the form open after a blank save, before the refresh lands', async () => {
    mockSaveDisplayName.mockResolvedValue({ status: 'success' })
    render(<AccountForm initialDisplayName="Alex" />)

    fireEvent.click(screen.getByRole('button', { name: EDIT_NAME }))
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')

    expect(screen.queryByRole('button', { name: EDIT_NAME })).toBeNull()
    expect(screen.getByLabelText('Display name')).toBeTruthy()
  })
})
