import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import TakeoffDetailView from './index'
import type { Takeoff, TakeoffDetail, TakeoffFlight } from '@/lib/flightlog/types'

// Same reasoning as browse-country-takeoffs/index.test.tsx: the real TakeoffsMap mounts an
// actual maplibre-gl MapLibreMap against a canvas, which jsdom cannot provide. Stubbed here so
// this suite can assert WHETHER the map section renders (and what it's handed) without a real
// GL context.
vi.mock('@/components/takeoffs-map', () => ({
  TakeoffsMap: ({ takeoffs }: { takeoffs: Takeoff[] }) => (
    <div data-testid="stub-takeoffs-map">{takeoffs.length} takeoff(s) on the map</div>
  ),
}))

// TakeoffFlightRow (#219) is a client component whose whole row navigates via useRouter, rather
// than a plain <Link> the way its own Track cell used to be — this renders it outside a mounted
// Next.js app router, same fix #218 needed for its own index.test.tsx.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

// config.ts carries 'server-only', which throws on a plain import outside a react-server
// bundling context (see takeoff-detail.test.ts's own fetcher mocks for the same reasoning) —
// this component only reads flightlogTakeoffUrl's return value, never the real implementation.
vi.mock('@/lib/flightlog/config', () => ({ flightlogTakeoffUrl: vi.fn(() => 'https://flightlog.org/stub') }))

const DETAIL: TakeoffDetail = {
  takeoffId: 179,
  name: 'Drammen, Solbergåsen',
  region: 'Buskerud',
  altitude: '401 meters asl',
  description: 'A fine site.',
  linkUrl: 'http://goo.gl/maps/eiVlQ',
  createdAt: null,
  updatedAt: '2023-04-09 18:21:29 Pilot Seven',
  siteRecords: [{ recordClass: 'PG', pilotName: 'Pilot Seventeen', distanceKm: 196.9, tripId: 9000005 }],
}

const FLIGHT: TakeoffFlight = {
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

const MAP_ENTRY: Takeoff = {
  takeoffId: 179,
  name: 'Drammen, Solbergåsen',
  lat: 59.77,
  lon: 10.05,
  wind: 56,
  countryId: 160,
  regionId: 6,
  subregionId: 0,
  altitude: 401,
  altitudeDiff: 3,
}

describe('TakeoffDetailView', () => {
  it('renders the name, region/altitude subtitle, description and site records', () => {
    render(
      <TakeoffDetailView
        countryId={160}
        countryName="Norway"
        detail={DETAIL}
        flights={[]}
        mapEntry={null}
        currentYear={2026}
        isSignedIn={false} isFollowed={false}
        followedPilotIds={[]}
      />,
    )

    screen.getByRole('heading', { name: 'Drammen, Solbergåsen' })
    screen.getByText(/Buskerud.*401 meters asl/)
    screen.getByText('A fine site.')
    screen.getByText(/Pilot Seventeen/)
  })

  it('lets a site record wrap below sm: so a long pilot name cannot widen the page', () => {
    render(
      <TakeoffDetailView
        countryId={160}
        countryName="Norway"
        detail={DETAIL}
        flights={[]}
        mapEntry={null}
        currentYear={2026}
        isSignedIn={false} isFollowed={false}
        followedPilotIds={[]}
      />,
    )

    expect(screen.getByText(/Pilot Seventeen/).closest('li')?.className).toContain('max-sm:flex-wrap')
  })

  it('links every flight row\'s pilot with a follow button; the row itself (not a Track link) is now the /flights/[tripId] navigation target', () => {
    render(
      <TakeoffDetailView
        countryId={160}
        countryName="Norway"
        detail={DETAIL}
        flights={[FLIGHT]}
        mapEntry={null}
        currentYear={2026}
        isSignedIn
        isFollowed
        followedPilotIds={[]}
      />,
    )

    expect(screen.getByRole('link', { name: 'Pilot Eighteen' }).getAttribute('href')).toBe('/pilots/900018')
    // getByRole throws if not found, so its return alone is the assertion. Exact name match, not
    // /follow/i — #219 gave the row itself role="button" too, and its own accessible name
    // includes "Follow" as part of the whole row's text, so a loose regex would match both.
    screen.getByRole('button', { name: 'Follow' })
    // #219: the flight row's own Track cell is plain text now that the whole row navigates
    // (see flight-row.test.tsx for the row-click/keydown coverage) — only the site record's
    // "View track" link remains a real link.
    const trackLinks = screen.getAllByRole('link', { name: 'View track' }).map((link) => link.getAttribute('href'))
    expect(trackLinks).not.toContain('/flights/9000006')
    expect(trackLinks).toContain('/flights/9000005')
  })

  it('marks a flight row\'s follow button as already-followed when its pilot id is in followedPilotIds', () => {
    render(
      <TakeoffDetailView
        countryId={160}
        countryName="Norway"
        detail={DETAIL}
        flights={[FLIGHT]}
        mapEntry={null}
        currentYear={2026}
        isSignedIn
        isFollowed={false}
        followedPilotIds={[900018]}
      />,
    )

    screen.getByRole('button', { name: 'Following' })
  })

  it('renders a sign-in prompt instead of a follow button when signed out', () => {
    render(
      <TakeoffDetailView
        countryId={160}
        countryName="Norway"
        detail={DETAIL}
        flights={[FLIGHT]}
        mapEntry={null}
        currentYear={2026}
        isSignedIn={false} isFollowed={false}
        followedPilotIds={[]}
      />,
    )

    // Exact name match, not /follow/i — the row itself also carries role="button" (#219), and
    // its own accessible name includes "Sign in to follow" as part of the whole row's text.
    expect(screen.queryByRole('button', { name: 'Follow' })).toBeNull()
    // One sign-in link in the header for the takeoff itself, one in the flight row for its pilot.
    expect(screen.getAllByRole('link', { name: /sign in to follow/i })).toHaveLength(2)
  })

  describe('takeoff follow button in the header', () => {
    function renderHeader(props: { isSignedIn: boolean; isFollowed: boolean }) {
      render(
        <TakeoffDetailView
          countryId={160}
          countryName="Norway"
          detail={DETAIL}
          flights={[]}
          mapEntry={null}
          currentYear={2026}
          followedPilotIds={[]}
          {...props}
        />,
      )
    }

    it('renders Follow signed in and not following, Following when following', () => {
      renderHeader({ isSignedIn: true, isFollowed: false })
      expect(screen.getByRole('button', { name: 'Follow' }).getAttribute('aria-pressed')).toBe('false')
    })

    it('renders Following when the viewer follows this takeoff', () => {
      renderHeader({ isSignedIn: true, isFollowed: true })
      expect(screen.getByRole('button', { name: 'Following' }).getAttribute('aria-pressed')).toBe('true')
    })

    it('renders a sign-in link to /sign-in when signed out', () => {
      renderHeader({ isSignedIn: false, isFollowed: false })
      expect(screen.getByRole('link', { name: /sign in to follow/i }).getAttribute('href')).toBe('/sign-in')
      expect(screen.queryByRole('button')).toBeNull()
    })
  })

  it('stacks the flights table into labelled rows below sm:', () => {
    const { container } = render(
      <TakeoffDetailView
        countryId={160}
        countryName="Norway"
        detail={DETAIL}
        flights={[FLIGHT]}
        mapEntry={null}
        currentYear={2026}
        isSignedIn={false} isFollowed={false}
        followedPilotIds={[]}
      />,
    )

    expect(container.querySelector('table')?.className).toContain('max-sm:block')
    expect(container.querySelector('tbody')?.className).toContain('max-sm:block')
    expect(container.querySelector('thead')?.className).toContain('max-sm:sr-only')
  })

  it('styles the header with form-label and right-aligns the Time column, leaving Date left-aligned', () => {
    render(
      <TakeoffDetailView
        countryId={160}
        countryName="Norway"
        detail={DETAIL}
        flights={[FLIGHT]}
        mapEntry={null}
        currentYear={2026}
        isSignedIn={false} isFollowed={false}
        followedPilotIds={[]}
      />,
    )

    for (const th of screen.getAllByRole('columnheader')) expect(th.className).toContain('form-label')
    expect(screen.getByRole('columnheader', { name: 'Time' }).className).toContain('text-right')
    expect(screen.getByRole('columnheader', { name: 'Date' }).className).not.toContain('text-right')
  })

  it('renders the deliberate empty state, not an empty table, when there are no flights this year', () => {
    render(
      <TakeoffDetailView
        countryId={160}
        countryName="Norway"
        detail={DETAIL}
        flights={[]}
        mapEntry={null}
        currentYear={2026}
        isSignedIn={false} isFollowed={false}
        followedPilotIds={[]}
      />,
    )

    expect(screen.queryByRole('table', { name: '' })).toBeNull()
    screen.getByText(/no flights recorded/i)
    screen.getByText(/2026 only/i)
  })

  it('renders the map when a known-location entry is supplied', () => {
    render(
      <TakeoffDetailView
        countryId={160}
        countryName="Norway"
        detail={DETAIL}
        flights={[]}
        mapEntry={MAP_ENTRY}
        currentYear={2026}
        isSignedIn={false} isFollowed={false}
        followedPilotIds={[]}
      />,
    )

    expect(screen.getByTestId('stub-takeoffs-map').textContent).toBe('1 takeoff(s) on the map')
  })

  // #11's explicit rule: omit the map entirely (no placeholder either) when the takeoff has no
  // known location, rather than rendering TakeoffsMap's own directory-oriented "no takeoffs
  // with a recorded location" copy, which reads confusingly on a page about exactly one
  // takeoff.
  it('omits the map entirely when mapEntry is null, rather than rendering a placeholder', () => {
    render(
      <TakeoffDetailView
        countryId={160}
        countryName="Norway"
        detail={DETAIL}
        flights={[]}
        mapEntry={null}
        currentYear={2026}
        isSignedIn={false} isFollowed={false}
        followedPilotIds={[]}
      />,
    )

    expect(screen.queryByTestId('stub-takeoffs-map')).toBeNull()
  })

  it('shows an icon in the empty-flights state', () => {
    const { container } = render(
      <TakeoffDetailView
        countryId={160}
        countryName="Norway"
        detail={DETAIL}
        flights={[]}
        mapEntry={null}
        currentYear={2026}
        isSignedIn={false} isFollowed={false}
        followedPilotIds={[]}
      />,
    )

    expect(container.querySelector('svg')).toBeTruthy()
  })

  it('links back to the country takeoffs directory and out to flightlog.org', () => {
    render(
      <TakeoffDetailView
        countryId={160}
        countryName="Norway"
        detail={DETAIL}
        flights={[]}
        mapEntry={null}
        currentYear={2026}
        isSignedIn={false} isFollowed={false}
        followedPilotIds={[]}
      />,
    )

    expect(screen.getByRole('link', { name: /back to norway takeoffs/i }).getAttribute('href')).toBe(
      '/countries/160/takeoffs',
    )
    screen.getByRole('link', { name: /view on flightlog.org/i })
  })

  it('shows a leading icon on the back-to-takeoffs link', () => {
    const { container } = render(
      <TakeoffDetailView countryId={160} countryName="Norway" detail={DETAIL} flights={[]} mapEntry={null} currentYear={2026} isSignedIn={false} isFollowed={false} followedPilotIds={[]} />,
    )

    expect(container.querySelector('svg')).toBeTruthy()
  })

  it('shows trailing icons on the external takeoff links', () => {
    const { container } = render(
      <TakeoffDetailView countryId={160} countryName="Norway" detail={DETAIL} flights={[]} mapEntry={null} currentYear={2026} isSignedIn={false} isFollowed={false} followedPilotIds={[]} />,
    )

    expect(container.querySelectorAll('a svg').length).toBeGreaterThanOrEqual(2)
  })

  it('rounds a half-tenth site record distance up', () => {
    render(
      <TakeoffDetailView
        countryId={160}
        countryName="Norway"
        detail={{ ...DETAIL, siteRecords: [{ recordClass: 'PG', pilotName: 'Pilot Seventeen', distanceKm: 12.35, tripId: 9000005 }] }}
        flights={[]}
        mapEntry={null}
        currentYear={2026}
        isSignedIn={false} isFollowed={false}
        followedPilotIds={[]}
      />,
    )

    screen.getByText(/Pilot Seventeen — 12\.4 km/)
  })
})
