import { createElement } from 'react'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FeedEntryRow } from '@/features/browse-flight-feed/components/feed-entry-row'
import type { FeedEntry } from '@/features/browse-flight-feed/feed'
import { FeedView, FlightFeedView } from '@/features/browse-flight-feed'
import { SignedOutHome } from '@/features/browse-flight-feed/signed-out-home'
import { getRecentTrackedFlights } from '@/lib/flightlog/recent-public-flights'
import type { TakeoffFlight } from '@/lib/flightlog/types'
import { areRowsNewestFirst, everyRowIsUntracked, readRows, type RowInfo } from './lib/feed-rows'
import { isFeedSettled, isNotFollowingPromptShown, isSignedOutHomeSettled } from './lib/feed-settle'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('@/lib/flightlog/recent-public-flights', () => ({ getRecentTrackedFlights: vi.fn() }))

const PILOT_WITH_TRACK = 4549
const PILOT_WITHOUT_TRACK = 12677
const TRACKED_TRIP_ID = 1001428

const baseEntry: FeedEntry = {
  pilot: { userId: PILOT_WITH_TRACK, name: 'Ada Lovelace', country: null, club: null },
  flight: {
    tripId: TRACKED_TRIP_ID,
    userId: PILOT_WITH_TRACK,
    date: '2026-05-01',
    country: null,
    takeoff: 'Voss',
    takeoffRef: null,
    glider: null,
    duration: '2:15',
    flightCount: 1,
    distanceKm: 38.4,
    openDistanceKm: null,
    note: null,
  },
  track: 'tracked',
  newness: 'not-new',
  trackedAt: '20260501000000',
}

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
})

function renderRows(entries: FeedEntry[]): HTMLElement {
  const { container } = render(
    createElement(
      'table',
      null,
      createElement(
        'tbody',
        null,
        entries.map((entry, index) => createElement(FeedEntryRow, { key: index, entry })),
      ),
    ),
  )
  return container
}

function entryOn(date: string, overrides: Partial<FeedEntry> = {}): FeedEntry {
  return { ...baseEntry, ...overrides, flight: { ...baseEntry.flight, ...overrides.flight, date } }
}

function row(overrides: Partial<RowInfo>): RowInfo {
  return { date: '1 May 2026', pilot: 'Ada Lovelace', hasTrackLink: false, trackLabel: 'none', ...overrides }
}

describe('readRows', () => {
  it('reads a tracked FeedEntryRow as a track row labelled "View track"', () => {
    const [tracked] = readRows(renderRows([baseEntry]))
    expect(tracked.hasTrackLink).toBe(true)
    expect(tracked.trackLabel).toBe('View track')
  })

  it('reads an untracked FeedEntryRow as no track, labelled "none"', () => {
    const untracked = entryOn('2026-05-01', {
      track: 'untracked',
      pilot: { ...baseEntry.pilot, userId: PILOT_WITHOUT_TRACK },
    })
    const [result] = readRows(renderRows([untracked]))
    expect(result.hasTrackLink).toBe(false)
    expect(result.trackLabel).toBe('none')
  })

  it('reads a hand-built row with a missing or blank sixth cell as no track with an empty label', () => {
    const container = document.createElement('div')
    container.innerHTML =
      '<table><tbody><tr><td>1 May 2026</td><td>Ada</td></tr><tr><td>1 May 2026</td><td>Ada</td><td></td><td></td><td></td><td>  </td></tr></tbody></table>'
    const rows = readRows(container)
    expect(rows.map((r) => [r.hasTrackLink, r.trackLabel])).toEqual([
      [false, ''],
      [false, ''],
    ])
  })

  it('reads the date text without the New badge', () => {
    const rows = readRows(renderRows([entryOn('2026-05-01', { newness: 'new' })]))
    expect(rows[0].date).toBe('1 May 2026')
  })

  it('is self-contained: its serialized source gives the same rows when rebuilt without module scope', () => {
    const container = renderRows([entryOn('2026-05-01', { newness: 'new' }), entryOn('2026-04-28', { track: 'untracked' })])
    const rebuilt = new Function(`return (${readRows.toString()})`)() as typeof readRows
    expect(rebuilt(container)).toEqual(readRows(container))
  })
})

describe('everyRowIsUntracked', () => {
  it('is true when there is at least one row and every label is exactly "none"', () => {
    expect(everyRowIsUntracked([row({}), row({})])).toBe(true)
  })

  it('is false for no rows', () => {
    expect(everyRowIsUntracked([])).toBe(false)
  })

  it('is false when one row among untracked rows shows "View track"', () => {
    expect(everyRowIsUntracked([row({}), row({ trackLabel: 'View track', hasTrackLink: true }), row({})])).toBe(false)
  })

  it('is false for a blank label', () => {
    expect(everyRowIsUntracked([row({}), row({ trackLabel: '' })])).toBe(false)
  })
})

describe('areRowsNewestFirst', () => {
  const orderedLists: [string, string[]][] = [
    ['a new-badged row then an older one', ['2026-05-01', '2026-04-28']],
    ['a Sept date then an older one', ['2026-09-05', '2026-08-28']],
    ['placeholder dates with day 00 and month 00', ['2026-05-01', '2026-05-00', '2026-00-00', '2025-12-31']],
    ['two equal dates', ['2026-05-01', '2026-05-01']],
  ]

  it.each(orderedLists)('is true for %s', (_name, dates) => {
    const entries = dates.map((date, index) => entryOn(date, { newness: index === 0 ? 'new' : 'not-new' }))
    expect(areRowsNewestFirst(readRows(renderRows(entries)))).toBe(true)
  })

  it('is false for an oldest-first list', () => {
    expect(areRowsNewestFirst(readRows(renderRows([entryOn('2026-04-28'), entryOn('2026-05-01')])))).toBe(false)
  })

  it('is false for no rows', () => {
    expect(areRowsNewestFirst([])).toBe(false)
  })

  it.each(['yesterday', 'Foo 2026'])('is false for a single row whose date text %j is unparseable', (date) => {
    expect(areRowsNewestFirst([row({ date })])).toBe(false)
  })
})

const PUBLIC_FLIGHT: TakeoffFlight = {
  tripId: 9000002,
  userId: 900002,
  pilotName: 'Pilot Two',
  club: null,
  glider: null,
  duration: '00:07',
  distanceKm: 2.9,
  note: null,
  date: '2026-11-09',
  timeOfDay: null,
}

const FEED_PROPS = {
  shownCount: 1,
  followedCount: null,
  shownTakeoffCount: 0,
  followedTakeoffCount: null,
  isLoading: false,
  entries: [],
  failedPilots: [],
  failedTakeoffs: [],
  hasSeenBefore: true,
}

type Predicate = () => boolean
type Settled = { signal: string; predicate: Predicate; renderSettled: (container: HTMLElement) => Promise<void> }

// What each wait settles on, rendered by the app's own components so a text change fails here.
const SETTLED: Settled[] = [
  {
    signal: 'signed-out rows',
    predicate: isSignedOutHomeSettled,
    renderSettled: async (container) => {
      vi.mocked(getRecentTrackedFlights).mockResolvedValue([PUBLIC_FLIGHT])
      render(await SignedOutHome({ defaultPilotId: 1 }), { container })
    },
  },
  {
    signal: 'signed-out fallback',
    predicate: isSignedOutHomeSettled,
    renderSettled: async (container) => {
      vi.mocked(getRecentTrackedFlights).mockResolvedValue([])
      render(await SignedOutHome({ defaultPilotId: 1 }), { container })
    },
  },
  {
    signal: 'not-following prompt',
    predicate: isNotFollowingPromptShown,
    renderSettled: async (container) => {
      render(
        createElement(FlightFeedView, {
          follows: { status: 'resolved', followedPilotIds: [], followedTakeoffs: [] },
          defaultPilotId: 1,
        }),
        { container },
      )
    },
  },
  {
    signal: 'feed rows',
    predicate: isFeedSettled,
    renderSettled: async (container) => {
      render(createElement(FeedView, { ...FEED_PROPS, entries: [baseEntry] }), { container })
    },
  },
  {
    signal: 'feed empty text',
    predicate: isFeedSettled,
    renderSettled: async (container) => {
      render(createElement(FeedView, FEED_PROPS), { container })
    },
  },
]

function attach(tag: 'main' | 'div', attributes: Record<string, string> = {}): HTMLElement {
  const element = document.createElement(tag)
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value)
  document.body.append(element)
  return element
}

const attachStreamingContainer = () => attach('div', { id: 'S:0', hidden: '' })

function rebuildFromSource(predicate: Predicate): Predicate {
  return new Function(`return (${predicate.toString()})`)() as Predicate
}

describe.each(SETTLED)('$signal wait', ({ predicate, renderSettled }) => {
  it('is settled when the content is in main', async () => {
    await renderSettled(attach('main'))
    expect(predicate()).toBe(true)
  })

  it('is not settled while the content sits in the hidden streaming container and main is empty', async () => {
    attach('main')
    await renderSettled(attachStreamingContainer())
    expect(predicate()).toBe(false)
  })

  it('is not settled for an empty main', () => {
    attach('main')
    expect(predicate()).toBe(false)
  })

  it('is not settled, and does not throw, for a document with no main', async () => {
    await renderSettled(attach('div'))
    expect(predicate()).toBe(false)
  })

  it('settles on its own source, rebuilt without module scope as Playwright sends it', async () => {
    await renderSettled(attach('main'))
    expect(rebuildFromSource(predicate)()).toBe(true)
  })
})

describe('isFeedSettled while the feed is still loading', () => {
  it('is not settled when main shows "Loading recent flights…"', () => {
    render(createElement(FeedView, { ...FEED_PROPS, isLoading: true }), { container: attach('main') })
    expect(isFeedSettled()).toBe(false)
  })
})
