import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { EvaluatedRequirement } from '@/lib/certificates/types'
import { CertificateChecklist } from './certificate-checklist'
import { renderInErrorBoundary } from '@/lib/testing/error-boundary'

const mockToggleAction = vi.fn()
vi.mock('./actions', () => ({ toggleCertificateChecklistItemAction: (...args: unknown[]) => mockToggleAction(...args) }))

const ITEMS: EvaluatedRequirement[] = [
  { kind: 'experience', id: 'total-hours', label: 'Total flight hours', unit: 'hours', current: 12, threshold: 40, satisfied: false },
  {
    kind: 'experience',
    id: 'flights-over-1h',
    label: 'Single flights over 1 hour',
    unit: 'flights',
    current: 1,
    threshold: 3,
    satisfied: false,
    caveat: 'Only counts rows flightlog.org recorded as a single flight.',
  },
  { kind: 'tenure', id: 'held-pp3-12-months', label: 'Held PP3 for at least 12 months', monthsHeld: 13, minMonths: 12, satisfied: true },
  { kind: 'manual', id: 'safety-course', label: 'Completed the sikkerhetskurs', checked: false },
]

beforeEach(() => {
  mockToggleAction.mockReset()
})

describe('CertificateChecklist', () => {
  it('shows an experience item as current / threshold', () => {
    render(<CertificateChecklist isOwner={false} items={ITEMS} level="PP4" />)
    screen.getByText('12.0 / 40.0 hours')
  })

  it('shows a tenure item as monthsHeld / minMonths months', () => {
    render(<CertificateChecklist isOwner={false} items={ITEMS} level="PP4" />)
    screen.getByText('13 / 12 months')
  })

  it('shows a tenure item with no months held as 0 / minMonths months', () => {
    const items: EvaluatedRequirement[] = [
      { kind: 'tenure', id: 'held-pp3-12-months', label: 'Held PP3 for at least 12 months', monthsHeld: null, minMonths: 12, satisfied: false },
    ]
    render(<CertificateChecklist isOwner={false} items={items} level="PP4" />)
    screen.getByText('0 / 12 months')
  })

  it('rounds a non-integer hours value to tenths instead of rendering a raw float', () => {
    const items: EvaluatedRequirement[] = [
      { kind: 'experience', id: 'total-hours', label: 'Total flight hours', unit: 'hours', current: 12.333333333333334, threshold: 40, satisfied: false },
    ]
    render(<CertificateChecklist isOwner={false} items={items} level="PP4" />)
    screen.getByText('12.3 / 40.0 hours')
  })

  it('renders a non-hours experience value as a plain integer, no decimal', () => {
    const items: EvaluatedRequirement[] = [
      { kind: 'experience', id: 'flights-over-1h', label: 'Single flights over 1 hour', unit: 'flights', current: 45, threshold: 3, satisfied: true },
    ]
    render(<CertificateChecklist isOwner={false} items={items} level="PP4" />)
    screen.getByText('45 / 3 flights')
  })

  it.each([
    ['floors an hours value just below the threshold instead of showing it as reached', 598 / 60, 10, false, '9.9 / 10.0 hours'],
    ['floors 2399 minutes against 40 hours to 39.9', 2399 / 60, 40, false, '39.9 / 40.0 hours'],
    ['shows an hours value exactly at the threshold as reached', 10, 10, true, '10.0 / 10.0 hours'],
  ])('%s', (_name, current, threshold, satisfied, summary) => {
    const items: EvaluatedRequirement[] = [
      { kind: 'experience', id: 'total-hours', label: 'Total flight hours', unit: 'hours', current, threshold, satisfied },
    ]
    render(<CertificateChecklist isOwner={false} items={items} level="PP3" />)
    screen.getByText(summary)
    expect(screen.queryByText('✓') === null).toBe(!satisfied)
  })

  it('floors a fractional non-hours value instead of rounding it up', () => {
    const items: EvaluatedRequirement[] = [
      { kind: 'experience', id: 'flights-over-1h', label: 'Single flights over 1 hour', unit: 'flights', current: 2.5, threshold: 3, satisfied: false },
    ]
    render(<CertificateChecklist isOwner={false} items={items} level="PP4" />)
    screen.getByText('2 / 3 flights')
  })

  it('shows an experience item\'s caveat as a footnote when it has one', () => {
    render(<CertificateChecklist isOwner={false} items={ITEMS} level="PP4" />)
    screen.getByText('Only counts rows flightlog.org recorded as a single flight.')
  })

  it('renders no caveat footnote for an experience item that has none', () => {
    render(<CertificateChecklist isOwner={false} items={ITEMS} level="PP4" />)
    const hoursRow = screen.getByText('Total flight hours').closest('div.flex-col')
    expect(hoursRow?.querySelector('p')).toBeNull()
  })

  it('shows a satisfied tenure item as complete', () => {
    render(<CertificateChecklist isOwner={false} items={ITEMS} level="PP4" />)
    const tenureRow = screen.getByText('Held PP3 for at least 12 months').closest('li')
    expect(tenureRow?.textContent).toContain('✓')
  })

  it('renders a manual item as a disabled checkbox for a non-owner', () => {
    render(<CertificateChecklist isOwner={false} items={ITEMS} level="PP4" />)
    const checkbox = screen.getByRole<HTMLInputElement>('checkbox', { name: /completed the sikkerhetskurs/i })
    expect(checkbox.disabled).toBe(true)
    expect(checkbox.checked).toBe(false)
  })

  it('renders a manual item as an enabled checkbox for the owner, and toggles it on click', async () => {
    mockToggleAction.mockResolvedValue({ status: 'success' })
    render(<CertificateChecklist isOwner items={ITEMS} level="PP4" />)

    const checkbox = screen.getByRole<HTMLInputElement>('checkbox', { name: /completed the sikkerhetskurs/i })
    expect(checkbox.disabled).toBe(false)

    fireEvent.click(checkbox)

    expect(mockToggleAction).toHaveBeenCalledWith('PP4', 'safety-course', true)
    await screen.findByRole('checkbox', { checked: true, name: /completed the sikkerhetskurs/i })
  })

  it('reverts the checkbox when the toggle action fails', async () => {
    mockToggleAction.mockResolvedValue({ status: 'error', message: 'Something went wrong updating your checklist. Try again.' })
    render(<CertificateChecklist isOwner items={ITEMS} level="PP4" />)

    fireEvent.click(screen.getByRole('checkbox', { name: /completed the sikkerhetskurs/i }))

    await screen.findByText('Something went wrong updating your checklist. Try again.')
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /completed the sikkerhetskurs/i }).checked).toBe(false)
  })

  it.each([false, true])('reverts the checkbox and shows an inline error when the toggle call rejects (initially checked: %s)', async (initiallyChecked) => {
    mockToggleAction.mockRejectedValue(new TypeError('Failed to fetch'))
    const items = ITEMS.map((item) => (item.kind === 'manual' ? { ...item, checked: initiallyChecked } : item))

    renderInErrorBoundary(<CertificateChecklist isOwner items={items} level="PP4" />)
    fireEvent.click(screen.getByRole('checkbox', { name: /completed the sikkerhetskurs/i }))

    await screen.findByText(/something went wrong/i)
    const checkbox = screen.getByRole<HTMLInputElement>('checkbox', { name: /completed the sikkerhetskurs/i })
    expect(checkbox.checked).toBe(initiallyChecked)
    await waitFor(() => expect(checkbox.disabled).toBe(false))
    expect(screen.queryByText('boundary')).toBeNull()
  })
})
