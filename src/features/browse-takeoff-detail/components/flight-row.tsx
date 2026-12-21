'use client'

import type { KeyboardEvent, MouseEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { TakeoffFlight } from '@/lib/flightlog/types'
import { CalendarDate } from '@/components/calendar-date'
import { FollowButton } from '@/components/follow-button'
import { STACKED_CELL } from '@/features/browse-pilot-logbook/stacked-cell'
import { formatKm } from '@/lib/flightlog/format-flight'

type TakeoffFlightRowProps = {
  flight: TakeoffFlight
  isFollowed: boolean
  isSignedIn: boolean
}

// The whole row is the navigation target (#213, ported by #219), not just the Track cell —
// unconditional Link, no `hasTrack` check the way browse-pilot-logbook's FlightRow has one:
// #11's own scope note, `trip_id` is already in hand from the row's own a=34 link, and
// `/flights/[tripId]`'s `getTrack` takes that bare number directly, so this row always has
// somewhere to go. This row has TWO nested interactive elements in the pilot cell (the pilot
// Link and FollowButton, which itself renders either a Link or a button) — unlike
// feed-entry-row.tsx's single nested Link, FollowButton has no onClick prop to hook into
// individually, so handleClick skips any click whose target sits inside an anchor or a button
// and the blank part of the Pilot cell still navigates. The target check in handleKeyDown
// generalizes the same way feed-entry-row.tsx's does.
// No role="button" here (#231, same fix as #221 on feed-entry-row.tsx): ARIA prohibits
// interactive content nested inside a button-role element, which the nested pilot link and
// FollowButton would violate. aria-label gives screen-reader users the same "this row is
// actionable" signal without asserting a role the markup can't validly hold.
export function TakeoffFlightRow({ flight, isFollowed, isSignedIn }: TakeoffFlightRowProps) {
  const router = useRouter()
  const href = `/flights/${flight.tripId}`

  function navigateToFlight() {
    router.push(href)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTableRowElement>) {
    if (event.target !== event.currentTarget) return
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    navigateToFlight()
  }

  function handleClick(event: MouseEvent<HTMLTableRowElement>) {
    if (isFromInteractiveElement(event.target)) return
    navigateToFlight()
  }

  return (
    <tr
      aria-label="View flight details"
      className="cursor-pointer max-sm:block max-sm:py-2 border-b border-rule hover:bg-rule/30"
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      tabIndex={0}
    >
      <td className={`py-2 pr-4 whitespace-nowrap tabular-nums ${STACKED_CELL}`} data-label="Date">
        {flight.date === null ? '—' : <CalendarDate value={flight.date} />}
      </td>
      <td className={`py-2 pr-4 text-right whitespace-nowrap tabular-nums ${STACKED_CELL}`} data-label="Time">{flight.timeOfDay ?? '—'}</td>
      <td className={`py-2 pr-4 ${STACKED_CELL}`} data-label="Pilot">
        <div className="flex min-w-0 items-center gap-2 max-sm:flex-wrap max-sm:justify-end">
          <Link className="underline underline-offset-2" href={`/pilots/${flight.userId}`}>
            {flight.pilotName}
          </Link>
          <FollowButton isFollowed={isFollowed} isSignedIn={isSignedIn} pilotId={flight.userId} variant="compact" />
        </div>
      </td>
      <td className={`py-2 pr-4 text-muted ${STACKED_CELL}`} data-label="Club">{flight.club ?? '—'}</td>
      <td className={`py-2 pr-4 text-muted ${STACKED_CELL}`} data-label="Glider">{flight.glider ?? '—'}</td>
      <td className={`py-2 pr-4 text-right whitespace-nowrap tabular-nums ${STACKED_CELL}`} data-label="Duration">{flight.duration ?? '—'}</td>
      <td className={`py-2 pr-4 text-right whitespace-nowrap tabular-nums ${STACKED_CELL}`} data-label="Distance">
        {flight.distanceKm === null ? '—' : `${formatKm(flight.distanceKm)} km`}
      </td>
      <td className={`py-2 pr-4 ${STACKED_CELL}`} data-label="Note">
        <span className="min-w-0 max-sm:wrap-anywhere">{flight.note ?? '—'}</span>
      </td>
      <td className={`py-2 ${STACKED_CELL}`} data-label="Track">
        <span>View track</span>
      </td>
    </tr>
  )
}

function isFromInteractiveElement(target: EventTarget) {
  return target instanceof Element && target.closest('a, button') !== null
}
