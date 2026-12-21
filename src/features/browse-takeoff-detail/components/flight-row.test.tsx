import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { TakeoffFlightRow } from '@/features/browse-takeoff-detail/components/flight-row'
import { STACKED_CELL } from '@/features/browse-pilot-logbook/stacked-cell'
import type { TakeoffFlight } from '@/lib/flightlog/types'

const mockPush = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}))

// Unmounts whatever a prior call left behind, same reasoning as feed-entry-row.test.tsx's own
// remountRow. Returns the <tr> itself directly, rather than screen.getByRole('button') — unlike
// FeedEntryRow, this row's own FollowButton also renders a <button> when signed in, so two
// elements share role="button" here and querying by role alone would be ambiguous.
function remountRow(flight: TakeoffFlight, isFollowed = false, isSignedIn = true) {
  cleanup()
  const { container } = render(
    <table>
      <tbody>
        <TakeoffFlightRow flight={flight} isFollowed={isFollowed} isSignedIn={isSignedIn} />
      </tbody>
    </table>,
  )
  return container.querySelector('tr') as HTMLTableRowElement
}

const BASE_FLIGHT: TakeoffFlight = {
  tripId: 9000006,
  userId: 900018,
  pilotName: 'Pilot Eighteen',
  club: 'Pyongyang Freedom Fighters',
  glider: 'Gin Camino M',
  duration: '02:41',
  distanceKm: 28,
  note: 'Good flight',
  date: '2026-07-17',
  timeOfDay: '10:52',
}

beforeEach(() => {
  mockPush.mockClear()
})

describe('TakeoffFlightRow', () => {
  it('navigates to the flight page when the row is clicked anywhere', () => {
    const row = remountRow(BASE_FLIGHT)

    fireEvent.click(row)

    expect(mockPush).toHaveBeenCalledWith('/flights/9000006')
  })

  it('navigates on Enter and Space, for keyboard users who cannot click', () => {
    const row = remountRow(BASE_FLIGHT)

    fireEvent.keyDown(row, { key: 'Enter' })
    fireEvent.keyDown(row, { key: ' ' })

    expect(mockPush).toHaveBeenCalledTimes(2)
    expect(mockPush).toHaveBeenCalledWith('/flights/9000006')
  })

  it('does not navigate on an unrelated keypress', () => {
    const row = remountRow(BASE_FLIGHT)

    fireEvent.keyDown(row, { key: 'Tab' })

    expect(mockPush).not.toHaveBeenCalled()
  })

  // The whole-row click handler and the nested pilot link both sit on the same row; without the
  // handler's target check for a nested anchor or button, clicking the pilot name would ALSO
  // push to the flight page.
  it('does not navigate to the flight page when the nested pilot link is clicked', () => {
    remountRow(BASE_FLIGHT)
    const pilotLink = screen.getByRole('link', { name: 'Pilot Eighteen' })

    fireEvent.click(pilotLink)

    expect(mockPush).not.toHaveBeenCalled()
  })

  // createEvent (rather than fireEvent) is used so the event objects survive dispatch and their
  // defaultPrevented flag can be inspected afterwards — mockPush not being called alone wouldn't
  // catch a preventDefault() hoisted above handleKeyDown's target-check guard, which would cancel
  // the pilot link's own native activation while still bailing before navigateToFlight() (see
  // feed-entry-row.test.tsx's sibling assertion for the same gap, #217).
  it('does not navigate to the flight page when Enter or Space is pressed on the nested pilot link', () => {
    remountRow(BASE_FLIGHT)
    const pilotLink = screen.getByRole('link', { name: 'Pilot Eighteen' })

    const enterEvent = createEvent.keyDown(pilotLink, { key: 'Enter' })
    fireEvent(pilotLink, enterEvent)
    const spaceEvent = createEvent.keyDown(pilotLink, { key: ' ' })
    fireEvent(pilotLink, spaceEvent)

    expect(mockPush).not.toHaveBeenCalled()
    expect(enterEvent.defaultPrevented).toBe(false)
    expect(spaceEvent.defaultPrevented).toBe(false)
  })

  // FollowButton has no onClick prop of its own, so the row's click handler skips any click whose
  // target sits inside a button (see flight-row.tsx's own doc comment); this pins that the follow
  // button itself is also protected, not just the pilot link beside it.
  it('does not navigate to the flight page when the follow button is clicked', () => {
    remountRow(BASE_FLIGHT, false, true)
    const followButton = screen.getByRole('button', { name: 'Follow' })

    fireEvent.click(followButton)

    expect(mockPush).not.toHaveBeenCalled()
  })

  it('navigates to the flight page when the blank part of the Pilot cell is clicked', () => {
    const row = remountRow(BASE_FLIGHT)
    const pilotWrapper = row.querySelector('td[data-label="Pilot"] > div') as HTMLDivElement

    fireEvent.click(pilotWrapper)

    expect(mockPush).toHaveBeenCalledTimes(1)
    expect(mockPush).toHaveBeenCalledWith('/flights/9000006')
  })

  it('does not navigate to the flight page when the follow button icon is clicked', () => {
    remountRow(BASE_FLIGHT, false, true)
    const icon = screen.getByRole('button', { name: 'Follow' }).querySelector('svg') as SVGElement

    fireEvent.click(icon)

    expect(mockPush).not.toHaveBeenCalled()
  })

  it('does not navigate to the flight page when the signed-out sign-in link is clicked', () => {
    remountRow(BASE_FLIGHT, false, false)

    fireEvent.click(screen.getByRole('link', { name: 'Sign in to follow' }))

    expect(mockPush).not.toHaveBeenCalled()
  })

  it('renders "View track" as plain text, not a link, now that the whole row navigates', () => {
    remountRow(BASE_FLIGHT)

    expect(screen.getByText('View track').tagName).not.toBe('A')
    expect(screen.queryByRole('link', { name: 'View track' })).toBeNull()
  })

  // A role="button" element gets no native activation from the browser, but Space still
  // triggers its default action for a role="button" — scrolling the page — unless
  // preventDefault() is called.
  it('prevents the default Space action (page scroll) when Space is pressed on the row', () => {
    const row = remountRow(BASE_FLIGHT)

    const keyDownEvent = createEvent.keyDown(row, { key: ' ' })
    fireEvent(row, keyDownEvent)

    expect(keyDownEvent.defaultPrevented).toBe(true)
  })

  // #231: role="button" was removed from the row since it can't validly hold that role while
  // nesting the interactive pilot link and FollowButton. aria-label carries the "this row is
  // actionable" signal instead, without asserting a role the markup can't validly hold.
  it('exposes an aria-label on the row instead of an invalid role="button"', () => {
    const row = remountRow(BASE_FLIGHT)

    expect(row.getAttribute('role')).toBeNull()
    expect(row.getAttribute('aria-label')).toBe('View flight details')
  })

  it('labels every cell for the stacked layout below sm:, in column order', () => {
    const row = remountRow(BASE_FLIGHT)

    const cells = [...row.querySelectorAll('td')]
    expect(cells.map((cell) => cell.getAttribute('data-label'))).toEqual(['Date', 'Time', 'Pilot', 'Club', 'Glider', 'Duration', 'Distance', 'Note', 'Track'])
    expect(row.className).toContain('max-sm:block')
    for (const cell of cells) expect(cell.className).toContain(STACKED_CELL)
  })

  it('wraps a long unbroken note anywhere and lets a long pilot name wrap beside Follow, below sm:', () => {
    const row = remountRow({ ...BASE_FLIGHT, note: 'x'.repeat(200) })

    const note = row.querySelector('td[data-label="Note"] > span')
    expect(note?.className).toContain('max-sm:wrap-anywhere')
    expect(note?.className).toContain('min-w-0')
    const pilotWrapper = row.querySelector('td[data-label="Pilot"] > div')
    expect(pilotWrapper?.className).toContain('max-sm:flex-wrap')
    expect(pilotWrapper?.className).toContain('min-w-0')
  })

  it('uses rule tokens, a muted Club and Glider, and a right-aligned Time cell', () => {
    const row = remountRow(BASE_FLIGHT)

    expect(row.className).toContain('border-rule')
    expect(row.className).toContain('hover:bg-rule/30')
    expect(row.className).not.toMatch(/black\/|white\/|dark:/)
    const cell = (label: string) => row.querySelector(`td[data-label="${label}"]`) as HTMLElement
    expect(cell('Time').className).toContain('text-right')
    expect(cell('Date').className).not.toContain('text-right')
    for (const label of ['Club', 'Glider']) {
      expect(cell(label).className).toContain('text-muted')
      expect(cell(label).className).not.toContain('opacity-')
    }
  })

})

describe('TakeoffFlightRow distance cell', () => {
  const distanceCell = (flight: TakeoffFlight) =>
    remountRow(flight).querySelector('[data-label="Distance"]')?.textContent

  it('rounds a half-tenth distance up', () => {
    expect(distanceCell({ ...BASE_FLIGHT, distanceKm: 1.15 })).toBe('1.2 km')
  })

  it('shows an em dash when the flight has no distance', () => {
    expect(distanceCell({ ...BASE_FLIGHT, distanceKm: null })).toBe('—')
  })
})
