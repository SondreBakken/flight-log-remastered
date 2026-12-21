import type { Flight, Pilot, TakeoffFlight, TakeoffRef, TrackIndexEntry } from '@/lib/flightlog/types'

// Each pilot's own recent slice must be at least as large as the merged feed: in the
// worst case one followed pilot supplies every entry, and slicing a pilot's history
// smaller than FEED_SIZE would silently drop flights that belonged in the final feed
// before the cross-pilot merge ever saw them.
export const FEED_SIZE = 30
export const RECENT_FLIGHTS_PER_PILOT = FEED_SIZE

// The traffic bound sliceRecentFlights's doc comment below promises: however many distinct
// years a pilot's RECENT_FLIGHTS_PER_PILOT slice actually touches (which for an inactive
// pilot can be far more than "one or two" — a pilot flying once a year spans as many years
// as the slice is deep), only the MOST RECENT this-many years are ever resolved for a GPS
// track. Flights whose year falls outside that window still render, just without a track
// link and with an unknown track state (the muted dash) — a visible, honest degradation for
// an inactive pilot, not a silent one.
export const MAX_YEARS_PER_PILOT = 2

// Bounds how many followed pilots one feed load fetches at all, independent of the
// per-pilot year cap above: however tight the per-pilot request cost is, a follow list of
// unbounded size must not be allowed to fan out unboundedly. See selectFeedPilotIds.
export const MAX_PILOTS_PER_FEED = 20

// The site-sourced twins of RECENT_FLIGHTS_PER_PILOT and MAX_PILOTS_PER_FEED, for the same two
// reasons: one followed takeoff can in the worst case supply every merged entry, so its slice
// must be at least FEED_SIZE deep, and a follow list of unbounded size must not fan out into
// unbounded takeoff requests. See selectFeedTakeoffs.
export const RECENT_FLIGHTS_PER_TAKEOFF = FEED_SIZE
export const MAX_TAKEOFFS_PER_FEED = 20

export type PilotFeedSuccess = {
  status: 'success'
  pilotId: number
  pilot: Pilot
  flights: Flight[]
  trackedTrips: TrackIndexEntry[]
  // The years whose track index was looked up for this load. A flight with no `trackedTrips`
  // entry is only known to be untracked when its year is listed here; otherwise its track state
  // was never checked (see trackStateOf).
  resolvedTrackYears: number[]
  // This pilot's watermark AS IT STOOD the instant their own fetch settled, captured by the
  // caller (use-flight-feed.ts) BEFORE it ever advances that watermark for this load — carried
  // on the result itself, rather than in a second map the caller must keep in sync by hand, so
  // "which watermark goes with which pilot's flights" cannot desynchronise from `results` (see
  // buildFeedEntries below, which used to take a separate watermarksAtLoad map for exactly this
  // reason). `null` means this pilot has never been seen before. A TRACKED flight (one with a
  // resolved `ts` this load) above it is new; at or below it, seenTripIdsAtLoad decides (the
  // watermark alone cannot say whether a flight below it was ever rendered).
  watermarkAtLoad: string | null
  // The same capture-before-write discipline as watermarkAtLoad: this pilot's remembered set of
  // previously-RENDERED trip ids, as it stood the
  // instant their fetch settled, from seen-trip-store (@/lib/seen-trip-store/storage). Deliberately
  // not scoped to literally-untracked flights only — it also holds a TRACKED flight's id, so that
  // if a LATER load's MAX_YEARS_PER_PILOT window slides past that flight's year and its `ts` goes
  // unresolved again, id memory (not the null-watermark default) answers "already seen" for it —
  // see classifyUntrackedNewness and shownTripIdsByPilot below (blocking finding #1: without this,
  // that flight would silently re-announce as new every time the window moves). `null` means no
  // entry has ever been recorded for this pilot — either a genuine first visit, or every
  // previously-remembered id has since aged out of this pilot's fetch window (see
  // seen-trip-ids.ts's replaceSeenTripIds) — both read the same way, as "new" for a flight with
  // no resolved `ts`. It decides two cases: a flight with NO resolved `ts` this load, and a
  // TRACKED flight at or below watermarkAtLoad (classifyTrackedNewness: in the set is not-new,
  // absent is new). A null set keeps such a tracked flight not-new, the opposite of the
  // untracked null default.
  seenTripIdsAtLoad: ReadonlySet<number> | null
}

export type PilotFeedFailure = {
  status: 'error'
  pilotId: number
  message: string
}

export type PilotFeedResult = PilotFeedSuccess | PilotFeedFailure

// The shape fetch-pilot-feed.ts (infra: talks to our own route handler over HTTP, nothing
// else) can honestly return. It cannot report `watermarkAtLoad` or `seenTripIdsAtLoad`
// — both are localStorage reads, and this module never touches localStorage — so the caller
// (use-flight-feed.ts) attaches them right after, before this ever becomes a real
// PilotFeedResult.
export type FetchedPilotFeedSuccess = Omit<PilotFeedSuccess, 'watermarkAtLoad' | 'seenTripIdsAtLoad'>
export type FetchedPilotFeedResult = FetchedPilotFeedSuccess | PilotFeedFailure

// A flight's "new since last visit" status. Only ever two states, not three: every flight either
// has a resolved `ts` this load (compare against the watermark, then id memory for one at or
// below it, classifyTrackedNewness) or it doesn't (id memory alone, classifyUntrackedNewness) —
// see toFeedEntries below. The
// 'unknown' state this type used to carry (a flight with genuinely no signal to check at all) is
// deliberately removed, not kept as unreachable dead code: id memory now remembers EVERY rendered
// flight's id, tracked or not (see PilotFeedSuccess's seenTripIdsAtLoad doc comment), so a flight
// whose `ts` goes unresolved on a later load — MAX_YEARS_PER_PILOT capping it out of the window —
// still has its own past render to check against, rather than falling through to "no signal at
// all". That is what makes deleting 'unknown' correct now, where it was not before this fix
// (blocking finding #1): both branches always resolve to 'new' or 'not-new'.
export type FlightNewness = 'new' | 'not-new'

// 'unknown' is a row whose track state was never looked up (a takeoff-sourced row, or a pilot row
// from a year outside the resolved track years), which is not the same as a looked-up 'untracked'.
export type TrackState = 'tracked' | 'untracked' | 'unknown'

// A followed takeoff as the feed shows it: its (countryId, takeoffId) identity plus the name the
// "via" marker renders.
export type NamedTakeoffRef = TakeoffRef & { name: string }

export type TakeoffFeedSuccess = {
  status: 'success'
  takeoff: NamedTakeoffRef
  flights: TakeoffFlight[]
}

export type TakeoffFeedFailure = {
  status: 'error'
} & TakeoffRef & { message: string }

export type TakeoffFeedResult = TakeoffFeedSuccess | TakeoffFeedFailure

export type FeedEntry = {
  // Set only on a row that exists in the feed because the viewer follows this takeoff, never on
  // a pilot-sourced row (a trip both followed sources report is deduped to the pilot's entry).
  // Its presence is also what marks the row as having no pilot-keyed watermark or seen-trip
  // state to write: the pilot on such a row may not be followed at all.
  viaTakeoff?: NamedTakeoffRef
  pilot: Pilot
  flight: Flight
  track: TrackState
  newness: FlightNewness
  // The tracked flight's own `ts`, or null when track is not 'tracked'. Carried on the entry (not
  // just folded into `newness`) so a caller can find the newest ts among the entries actually
  // SHOWN, per pilot, after the merge — see shownTrackedTsByPilot, which is what
  // use-flight-feed.ts advances each pilot's stored watermark to.
  trackedAt: string | null
}

export type RecentFlightsSlice = {
  flights: Flight[]
  years: number[]
}

function compareFlightsNewestFirst(a: Pick<Flight, 'date' | 'tripId'>, b: Pick<Flight, 'date' | 'tripId'>): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1
  // Same-day ties: an arbitrary but STABLE tiebreak (higher tripId first), needed
  // because two same-day flights would otherwise order however the source HTML happened
  // to list them, and that order is not something callers here control.
  return b.tripId - a.tripId
}

function sortFlightsNewestFirst(flights: Flight[]): Flight[] {
  return [...flights].sort(compareFlightsNewestFirst)
}

function yearOf(flight: Flight): number {
  return Number(flight.date.slice(0, 4))
}

/**
 * Slices a pilot's full history down to their most recent flights, AND derives which
 * years that slice touches — from the SLICE, never from the untrimmed history passed in,
 * and capped to the MAX_YEARS_PER_PILOT most recent of those years.
 *
 * The slice-not-history half is the traffic-safety property recorded in
 * docs/flightlog-api.md: resolving GPS tracks costs one request per pilot per year (see
 * getTrackedTripEntries in lib/flightlog/tracks.ts). But the slice alone does NOT bound the
 * year count: an infrequent pilot's RECENT_FLIGHTS_PER_PILOT most recent flights can still
 * span as many distinct years as the slice is deep (one flight a year for 30 years slices
 * to 30 years, not "one or two"). The explicit MAX_YEARS_PER_PILOT cap below is what
 * actually bounds it — flights outside the kept years still render, just without a track
 * link and with an unknown track state, the muted dash (see MAX_YEARS_PER_PILOT's doc comment).
 */
export function sliceRecentFlights(
  flights: Flight[],
  limit: number = RECENT_FLIGHTS_PER_PILOT,
): RecentFlightsSlice {
  const recent = sortFlightsNewestFirst(flights).slice(0, limit)
  const years = [...new Set(recent.map(yearOf))]
    .sort((a, b) => b - a)
    .slice(0, MAX_YEARS_PER_PILOT)
  return { flights: recent, years }
}

/**
 * Orchestrates one pilot's slice of the route's response: slices the already-fetched
 * logbook, then resolves which of the sliced flights have a GPS track (and each one's `ts`)
 * via the injected `resolveTrackedTrips` (in production, getTrackedTripEntries — see
 * route.ts). Kept here rather than inline in the route handler, and infra-free (no
 * 'server-only'/'next/cache' import) specifically so it can be unit tested with a stub in
 * check-feed.mts: the years passed to `resolveTrackedTrips` coming from the SLICE, not the
 * pilot's full history, is exactly the traffic-safety property this function exists to
 * keep correct.
 */
export async function loadRecentFlightsForPilot(
  pilotId: number,
  logbook: { pilot: Pilot; flights: Flight[] },
  resolveTrackedTrips: (pilotId: number, years: number[]) => Promise<TrackIndexEntry[]>,
  limit: number = RECENT_FLIGHTS_PER_PILOT,
): Promise<{ pilot: Pilot; flights: Flight[]; trackedTrips: TrackIndexEntry[]; resolvedTrackYears: number[] }> {
  const recent = sliceRecentFlights(logbook.flights, limit)
  const trackedTrips = await resolveTrackedTrips(pilotId, recent.years)
  return { pilot: logbook.pilot, flights: recent.flights, trackedTrips, resolvedTrackYears: recent.years }
}

/**
 * The site-sourced counterpart of sliceRecentFlights: a followed takeoff's flights, newest
 * first, capped to RECENT_FLIGHTS_PER_TAKEOFF. Rows without a date are dropped before the cap,
 * since they can never render in the feed and must not take a slot from a row that can.
 */
export function sliceRecentTakeoffFlights(
  flights: TakeoffFlight[],
  limit: number = RECENT_FLIGHTS_PER_TAKEOFF,
): TakeoffFlight[] {
  return flights
    .filter((flight): flight is TakeoffFlight & { date: string } => flight.date !== null)
    .sort(compareFlightsNewestFirst)
    .slice(0, limit)
}

// Above the watermark is new. At or below it, the watermark cannot tell "rendered and seen" from
// "never rendered" (a load that renders X and cuts an older Y advances the watermark to X's ts),
// so the seen-trip set decides: a flight is not-new only if its id was recorded. A null set
// (nothing recorded for this pilot) keeps the watermark's verdict of not-new.
//
// Strictly greater-than, not greater-or-equal. The reason is NOT flightlog.org's own `ts=`
// query param semantics on the track-index request (tracks.ts hardcodes `ts=0` and fetches a
// whole year, then filters locally — the upstream param's own inclusivity is never exercised
// on this path). It's simpler than that: the watermark stores the newest `ts` this pilot has
// already had advanced to (see shownTrackedTsByPilot/advanceWatermark), so a flight whose own
// `ts` exactly equals the watermark is the flight that watermark was LAST set from — rendered,
// so its id is in the seen set. `watermarkAtLoad === null` (this pilot has never been seen before)
// means everything trackable is new, not nothing — the honest reading of "no watermark yet".
function classifyTrackedNewness(
  trackedAt: string,
  tripId: number,
  watermarkAtLoad: string | null,
  seenAtLoad: ReadonlySet<number> | null,
): FlightNewness {
  if (watermarkAtLoad === null) return 'new'
  if (trackedAt > watermarkAtLoad) return 'new'
  if (seenAtLoad === null) return 'not-new'
  return seenAtLoad.has(tripId) ? 'not-new' : 'new'
}

// The id-memory counterpart, membership rather than a comparison: a flight with no resolved
// `ts` this load — genuinely untracked, or tracked but pushed out of MAX_YEARS_PER_PILOT's
// window (see PilotFeedSuccess's seenTripIdsAtLoad doc comment) — has no timestamp to compare,
// only its own trip id against the pilot's remembered set (see seen-trip-ids.ts's
// replaceSeenTripIds for how that set is maintained). `seenAtLoad === null` mirrors the tracked
// case's `watermarkAtLoad === null` exactly — no entry recorded yet reads as "new", the same
// honest first-visit default, not a fabricated "not new".
function classifyUntrackedNewness(tripId: number, seenAtLoad: ReadonlySet<number> | null): FlightNewness {
  if (seenAtLoad === null) return 'new'
  return seenAtLoad.has(tripId) ? 'not-new' : 'new'
}

// No track entry only means "untracked" when the flight's year was looked up; a year outside
// the resolved window was never checked, so the honest state is 'unknown'.
function trackStateOf(trackedAt: string | null, flight: Flight, resolvedYears: ReadonlySet<number>): TrackState {
  if (trackedAt !== null) return 'tracked'
  return resolvedYears.has(yearOf(flight)) ? 'untracked' : 'unknown'
}

function toFeedEntries(result: PilotFeedSuccess): FeedEntry[] {
  const trackedAtByTripId = new Map(result.trackedTrips.map((entry) => [entry.tripId, entry.updatedAt]))
  const resolvedYears = new Set(result.resolvedTrackYears)
  return result.flights.map((flight) => {
    const trackedAt = trackedAtByTripId.get(flight.tripId) ?? null
    return {
      pilot: result.pilot,
      flight,
      track: trackStateOf(trackedAt, flight, resolvedYears),
      newness:
        trackedAt !== null
          ? classifyTrackedNewness(trackedAt, flight.tripId, result.watermarkAtLoad, result.seenTripIdsAtLoad)
          : classifyUntrackedNewness(flight.tripId, result.seenTripIdsAtLoad),
      trackedAt,
    }
  })
}

// A site-sourced row carries only what the takeoff's flight table publishes, so what it cannot
// know is stated rather than guessed: no pilot country, no per-row flight count or open
// distance, an unknown track state (never looked up), and never 'new' (newness is a pilot-keyed watermark/seen-trip concept,
// and the pilot here may not be followed). A row with no date cannot be placed in the sorted
// feed and is dropped.
function toSiteFeedEntries(result: TakeoffFeedSuccess): FeedEntry[] {
  const { takeoff } = result
  return result.flights.flatMap((flight): FeedEntry[] => {
    if (flight.date === null) return []
    return [
      {
        viaTakeoff: takeoff,
        pilot: { userId: flight.userId, name: flight.pilotName, country: null, club: flight.club },
        flight: {
          tripId: flight.tripId,
          userId: flight.userId,
          date: flight.date,
          country: null,
          takeoff: takeoff.name,
          takeoffRef: { countryId: takeoff.countryId, takeoffId: takeoff.takeoffId },
          glider: flight.glider,
          duration: flight.duration,
          flightCount: 0,
          distanceKm: flight.distanceKm,
          openDistanceKm: null,
          note: flight.note,
        },
        track: 'unknown',
        newness: 'not-new',
        trackedAt: null,
      },
    ]
  })
}

function compareTakeoffRefs(a: TakeoffRef, b: TakeoffRef): number {
  return a.countryId - b.countryId || a.takeoffId - b.takeoffId
}

// A trip is reported once: first entry per trip id wins. Callers list pilot entries before site
// entries, so a trip both sources report keeps the pilot's entry, which carries the watermark-based
// newness.
//
// Trip id alone is not enough. a=28 folds same-day, same-glider flights into ONE row with one
// tripId and flightCount > 1 (see Flight in lib/flightlog/types.ts), while a=42 lists one row per
// trip (each row has its own time of day and trip link; see parseFlightRows). A followed pilot's
// 6-flight day at a followed takeoff is therefore one pilot row plus up to 5 site rows with other
// trip ids. A site entry is dropped when a pilot-sourced entry already covers the same pilot on
// the same date: the logbook is the complete record of that pilot's day. The match is (userId,
// date), not glider, because a=42's glider text (e.g. "Gin Camino M (white/red)") is not
// guaranteed to equal a=28's.
function dedupeEntries(entries: FeedEntry[]): FeedEntry[] {
  const pilotDays = new Set(
    entries.filter((entry) => !entry.viaTakeoff).map((entry) => pilotDayKey(entry.flight)),
  )
  const byTripId = new Map<number, FeedEntry>()
  for (const entry of entries) {
    if (entry.viaTakeoff && pilotDays.has(pilotDayKey(entry.flight))) continue
    if (!byTripId.has(entry.flight.tripId)) byTripId.set(entry.flight.tripId, entry)
  }
  return [...byTripId.values()]
}

function pilotDayKey(flight: { userId: number; date: string }): string {
  return `${flight.userId}|${flight.date}`
}

/**
 * Merges every followed pilot's already-sliced flights into one feed: flattens the
 * successful results, sorts newest first across ALL pilots (not per pilot), then slices
 * to the feed size. Failed pilots contribute no entries here — see failedPilotResults,
 * which surfaces them instead of letting them disappear silently.
 *
 * Followed takeoffs' flights join the same merge. They are deduped (by trip id, and by pilot and date against pilot entries) BEFORE the sort and
 * slice: pilot entries first, then site entries in ascending (countryId, takeoffId) order, first
 * wins. Deduping after the slice would let a duplicate of a truncated pilot entry survive.
 *
 * Each success result carries its own `watermarkAtLoad` (see PilotFeedSuccess) — read at the
 * start of this load, before any pilot's watermark advances — so classification here can never
 * observe a watermark that has already moved past what it's being compared against.
 */
export function buildFeedEntries(
  results: PilotFeedResult[],
  limit: number = FEED_SIZE,
  takeoffResults: readonly TakeoffFeedResult[] = [],
): FeedEntry[] {
  const pilotEntries = results
    .filter((result): result is PilotFeedSuccess => result.status === 'success')
    .flatMap(toFeedEntries)
  const siteEntries = takeoffResults
    .filter((result): result is TakeoffFeedSuccess => result.status === 'success')
    .sort((a, b) => compareTakeoffRefs(a.takeoff, b.takeoff))
    .flatMap(toSiteFeedEntries)
  const entries = dedupeEntries([...pilotEntries, ...siteEntries])
  entries.sort((a, b) => compareFlightsNewestFirst(a.flight, b.flight))
  return entries.slice(0, limit)
}

// The count the UI surfaces (see index.tsx) — among the flights actually shown, not among
// every flight fetched, since only shown flights are what "you've now seen this" can honestly
// mean. Counts 'new' only, tracked or untracked alike (#62 gave untracked flights the same
// two-state classification tracked ones already had — see FlightNewness's doc comment).
export function countNewEntries(entries: readonly FeedEntry[]): number {
  return entries.filter((entry) => entry.newness === 'new').length
}

// The per-pilot advance candidate for use-flight-feed.ts's watermark update, derived from
// entries actually RENDERED in the merged, FEED_SIZE-truncated feed — never from every flight
// fetched. A flight truncated out of the merge, or belonging to a pilot whose slice never made
// the cut, must not be marked "seen": the user never saw it (this was the bug — a fetched-but-
// unrendered flight silently advanced the watermark past itself, with no way to un-see it).
// Only entries with a resolved track ts (trackedAt !== null) can advance anything; an entry with
// no resolved ts has no ts to advance to — see shownTripIdsByPilot for its id-memory counterpart,
// which remembers this same rendered set (plus every OTHER rendered flight's id too).
export function shownTrackedTsByPilot(entries: readonly FeedEntry[]): Map<number, string> {
  const maxByPilot = new Map<number, string>()
  for (const entry of entries) {
    if (entry.trackedAt === null) continue
    const pilotId = entry.pilot.userId
    const current = maxByPilot.get(pilotId)
    if (current === undefined || entry.trackedAt > current) maxByPilot.set(pilotId, entry.trackedAt)
  }
  return maxByPilot
}

// Id memory's write-side counterpart to shownTrackedTsByPilot, feeding seen-trip-store's
// recordSeenTripIds instead of watermark-store's recordSeen: EVERY rendered flight's trip id,
// tracked or not, per pilot, that actually made it into the merged, FEED_SIZE-truncated feed.
// Deliberately not scoped to untracked entries only (that was the pre-fix version, and the
// source of blocking finding #1): a TRACKED flight's id must also be remembered, so that if a
// LATER load's MAX_YEARS_PER_PILOT window slides past its year — its `ts` goes unresolved again
// — id memory can still answer "already seen" instead of the null-signal default of "new" (see
// classifyUntrackedNewness and PilotFeedSuccess's seenTripIdsAtLoad doc comment). Same "only
// what was actually rendered" rule as shownTrackedTsByPilot either way — see seen-trip-ids.ts's
// replaceSeenTripIds doc comment for the full trap this guards against. A pilot contributing
// zero rendered entries this load is simply absent from the returned map —
// use-flight-feed.ts only calls recordSeenTripIds for pilots present here, so that absence is
// what keeps such a pilot's stored set completely untouched.
export function shownTripIdsByPilot(entries: readonly FeedEntry[]): Map<number, Set<number>> {
  const idsByPilot = new Map<number, Set<number>>()
  for (const entry of entries) {
    const pilotId = entry.pilot.userId
    const ids = idsByPilot.get(pilotId) ?? new Set<number>()
    ids.add(entry.flight.tripId)
    idsByPilot.set(pilotId, ids)
  }
  return idsByPilot
}

// This load's whole fetched scope, per successful pilot — the bound replaceSeenTripIds's
// replace formula relies on (see its own doc comment): a pilot's remembered set can never grow
// past however many trip ids were actually fetched for them this load, which is itself bounded
// by RECENT_FLIGHTS_PER_PILOT. Deliberately EVERY fetched flight, tracked or not — narrowing
// this to only untracked ids (the pre-fix version) would prune a tracked flight's id back out of
// memory the moment it resolves a track, defeating the exact fallback shownTripIdsByPilot exists
// to feed (blocking finding #1: a flight briefly tracked, then pushed back out of the resolved
// window later, must still be found in memory). Includes EVERY successful pilot, even one with
// zero flights (an empty Set, not a missing key) — unlike shownTripIdsByPilot above, whose keys
// are exactly who to WRITE for. A failed pilot is excluded entirely: there is no fetched scope
// to prune against, and no read happened, so nothing about their stored entry should move (the
// second trap #62 calls out — #5 already got this right for watermarks).
export function fetchedTripIdsByPilot(results: readonly PilotFeedResult[]): Map<number, Set<number>> {
  const idsByPilot = new Map<number, Set<number>>()
  for (const result of results) {
    if (result.status !== 'success') continue
    idsByPilot.set(result.pilotId, new Set(result.flights.map((flight) => flight.tripId)))
  }
  return idsByPilot
}

// Whether ANY successfully-loaded pilot has been seen before, from EITHER store — a recorded
// watermark or a recorded seen-trip (id memory) entry. False only when every one of them is
// being seen for the very first time in both respects. Drives the "since your last visit"
// caption (see index.tsx's NewSinceLastVisitNotice): a genuine first-time visitor has no "last
// visit" to report a count against, however many flights read as 'new' by construction of
// classifyTrackedNewness/classifyUntrackedNewness's null-signal case above. Checking only
// watermarkAtLoad would be wrong on its own: a pilot who has been followed for months but has
// never uploaded a single GPS track (the exact case #62 exists for) would never accumulate a
// watermark, and would wrongly read as "first visit" forever.
export function anyPilotHasPriorVisit(results: readonly PilotFeedResult[]): boolean {
  return results.some(
    (result) =>
      result.status === 'success' &&
      (result.watermarkAtLoad !== null || result.seenTripIdsAtLoad !== null),
  )
}

export function failedPilotResults(results: PilotFeedResult[]): PilotFeedFailure[] {
  return results.filter((result): result is PilotFeedFailure => result.status === 'error')
}

export function failedTakeoffResults(results: readonly TakeoffFeedResult[]): TakeoffFeedFailure[] {
  return results.filter((result): result is TakeoffFeedFailure => result.status === 'error')
}

export type FeedPilotSelection = {
  pilotIds: number[]
  // The full followed count when truncation happened, so callers can show an honest notice
  // ("following 50, showing 20") instead of truncating silently — null means every followed
  // pilot is included.
  followedCount: number | null
}

/**
 * Bounds how many followed pilots one feed load fetches (MAX_PILOTS_PER_FEED), so a large
 * follow list cannot fan out into an unbounded number of per-pilot requests. Selection is
 * by ascending pilot id — arbitrary but deterministic, so the same pilots show on every
 * load rather than a different random subset each time.
 */
export function selectFeedPilotIds(
  followedIds: Iterable<number>,
  limit: number = MAX_PILOTS_PER_FEED,
): FeedPilotSelection {
  const sorted = [...followedIds].sort((a, b) => a - b)
  return {
    pilotIds: sorted.slice(0, limit),
    followedCount: sorted.length > limit ? sorted.length : null,
  }
}

export type FeedTakeoffSelection = {
  takeoffs: TakeoffRef[]
  // The full followed count when truncation happened (see FeedPilotSelection), null otherwise.
  followedCount: number | null
}

/**
 * Bounds how many followed takeoffs one feed load fetches (MAX_TAKEOFFS_PER_FEED), the way
 * selectFeedPilotIds does for pilots: ascending (countryId, takeoffId), so the same takeoffs
 * show on every load.
 */
export function selectFeedTakeoffs(
  followedTakeoffs: readonly TakeoffRef[],
  limit: number = MAX_TAKEOFFS_PER_FEED,
): FeedTakeoffSelection {
  const sorted = [...followedTakeoffs].sort(compareTakeoffRefs)
  return {
    takeoffs: sorted.slice(0, limit),
    followedCount: sorted.length > limit ? sorted.length : null,
  }
}
