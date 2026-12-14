import { createElement } from 'react'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FeedEntryRow } from '@/features/browse-flight-feed/components/feed-entry-row'
import type { FeedEntry } from '@/features/browse-flight-feed/feed'
import { areRowsNewestFirst, everyRowIsUntracked, readRows, type RowInfo } from './lib/feed-rows'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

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
  hasTrack: true,
  newness: 'not-new',
  trackedAt: '20260501000000',
}

afterEach(cleanup)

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
      hasTrack: false,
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
    const container = renderRows([entryOn('2026-05-01', { newness: 'new' }), entryOn('2026-04-28', { hasTrack: false })])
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
