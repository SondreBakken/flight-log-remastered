export type Pilot = {
  userId: number
  name: string
  country: string | null
  club: string | null
}

// A pilot's own id, shared by every store or route that validates one — follow-store (who is
// followed), watermark-store (whose flights have been seen), and the recent-flights route
// (the :userId path param). None of those own this primitive; it is a flightlog.org identifier
// like `Pilot.userId` above, so it lives beside it rather than in whichever store happened to
// need it first.
export type PilotId = Pilot['userId']

// isSafeInteger, not isInteger: values past 2^53 (e.g. from `1e308` or an over-precision
// literal in stored JSON) still pass isInteger after float coercion but are not real ids.
export function isValidPilotId(value: unknown): value is PilotId {
  return isPositiveSafeInteger(value)
}

// The `country_id`/`start_id` pair carried in the logbook's own takeoff link (`a=42&country_id=
// N&start_id=M`) — the approved #76 join key against `Takeoff.countryId`/`takeoffId`, verified
// 5/5 sampled across 4 countries against fixtures/takeoffs-160.html (a local, untracked fixture). `takeoff` (below) is
// display text scraped independently of this ref, so a flight can carry a name with no ref
// (link-less or malformed href — see parse-flights.ts's readTakeoffRef) or, in principle, a ref
// whose id isn't in a given takeoff dataset; either case is this app's business to render as a
// visible unmatched omission (see browse-flown-sites-map/join-flown-sites.ts), never to drop.
export type TakeoffRef = { countryId: number; takeoffId: number }

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

// Same id rule as isValidPilotId, named for what it validates, like isValidTripId in
// seen-trip-store/seen-trip-ids.ts.
export function isValidTakeoffRef(value: unknown): value is TakeoffRef {
  if (typeof value !== 'object' || value === null) return false
  const { countryId, takeoffId } = value as Record<string, unknown>
  return isPositiveSafeInteger(countryId) && isPositiveSafeInteger(takeoffId)
}

// A row from a=28's pilot logbook. flightlog.org aggregates same-day, same-glider flights
// into a single row (rendered `"00:10/ 2"`) — when `flightCount > 1`, `duration` is the GROUP
// TOTAL across those flights, not a per-flight duration (#68, measured against rqtid=1's
// independently labelled "Time (hours)" column: pilot 12677's own logbook has four rows, two
// of them aggregated, totalling ten flights across 51 minutes, and that sum matches the column
// exactly). flightlog.org publishes no per-flight breakdown for an aggregated row, so there is
// no honest per-flight duration to compute here — see format-flight.ts's formatFlightDuration
// for how this renders without implying one.
export type Flight = {
  tripId: number
  userId: number
  date: string
  country: string | null
  takeoff: string | null
  takeoffRef: TakeoffRef | null
  glider: string | null
  duration: string | null
  flightCount: number
  distanceKm: number | null
  openDistanceKm: number | null
  note: string | null
}

export type TrackPoint = {
  lon: number
  lat: number
  altitude: number
  secondsFromStart: number
}

export type MaxSpeedKind = '10s/60s' | 'mean/top'

// Total distance (its own labeled line in the two 2010-era GpsDump fixtures, track-233524.kml
// and track-235690.kml) is read nowhere in this file — the newer GpsDumpAndroid format has no
// equivalent line to reconcile it against, so it stays unparsed rather than added as a field
// only the older fixtures could ever populate.
export type TrackStats = {
  date: string | null
  startFinish: string | null
  duration: string | null
  maxAltitude: number | null
  minAltitude: number | null
  maxSpeed: string | null
  // Which label the maxSpeed pair was read under; null iff maxSpeed is null.
  maxSpeedKind: MaxSpeedKind | null
  maxClimb: string | null
  minClimb: string | null
}

// A stats-block parse outcome, one of two states — deliberately not three. ScoringGeometryResult
// (below) needs `null` because a flight can genuinely lack a given scoring geometry. The stats
// block is different: every fixture sampled (see parse-track.ts's parseStats, both current-format
// and 2010-era GpsDump exports) carries one, so there is no observed "this flight legitimately has
// no statistics" case to keep distinct from "unreadable" — only parsed vs `'unparseable'` (markup
// present but none of the known label variants matched it, or the block was empty/missing
// entirely; both collapse to the same "nothing to show, and it's not because the flight has
// nothing" signal). Note this folds a genuinely distinct third case — "the block is missing
// entirely" vs. "the block is present but this exporter's wording isn't recognised" — into one
// signal; kept collapsed rather than split into its own state because no sampled fixture has
// ever shown the "missing entirely" shape to actually confirm it needs distinguishing. See
// parse-track.test.ts and scripts/check-parsers.mts for what's pinned.
export type TrackStatsResult = TrackStats | 'unparseable'

// The five single-LineString scoring geometries flightlog.org computes from a track, keyed
// by the KML's own `Metadata/@type` value (see parse-track.ts).
export type LineScoringGeometryKind =
  | 'distance_5_point'
  | 'distance_4_point'
  | 'distance_3_point'
  | 'distance_open'
  | 'distance_out_and_return'

// The two triangle scoring geometries (#58). Unlike the five kinds above, a triangle
// placemark's geometry is a MultiGeometry: a closed 3-vertex loop (the triangle itself) plus
// a 2-point connector joining that loop to the rest of the flight — never a single ordered
// LineString. See TriangleScoringGeometry below and parse-track.ts's parseTriangleGeometry
// for how that different shape is parsed and what turnpoint correspondence it needs.
export type TriangleScoringGeometryKind = 'distance_flat_triangle' | 'distance_fai_triangle'

export type ScoringGeometryKind = LineScoringGeometryKind | TriangleScoringGeometryKind

// The KML's own English `<name>` value for each kind, verbatim (measured against every
// sampled fixture) — used as a fallback label for a geometry a flight doesn't have (see
// scoring-overlay.ts's scoringLabel). Also the single exhaustive source everything else
// keyed by `ScoringGeometryKind` derives from: `Record<ScoringGeometryKind, string>` forces
// TypeScript to reject this object if a kind is ever added to the union without an entry
// here, so `SCORING_KINDS` below (and parse-track.ts's own key enumeration) can never drift
// out of sync with the type — there is exactly one place left to update, not several.
export const SCORING_KIND_LABELS: Record<ScoringGeometryKind, string> = {
  distance_5_point: 'Distance over 5 points',
  distance_4_point: 'Distance over 4 points',
  distance_3_point: 'Distance over 3 points',
  distance_open: 'Open distance',
  distance_out_and_return: 'Out-and-return distance',
  distance_flat_triangle: 'Flat triangle',
  distance_fai_triangle: 'FAI triangle',
}

// Display/parse order: the order flightlog.org's own KML lists the geometries in (see every
// fixtures/track-*.kml), not alphabetical or by distance — preserved here because object key
// order is insertion order for string keys, and SCORING_KIND_LABELS above is already written
// in that same order.
export const SCORING_KINDS: ScoringGeometryKind[] = Object.keys(SCORING_KIND_LABELS) as ScoringGeometryKind[]

// Fields every parsed scoring geometry carries regardless of shape. `name` is the KML's own
// English `<name>` value, used verbatim rather than a name invented here.
type ScoringGeometryBase = {
  name: string
  distanceKm: number
}

// `turnpointIndices` are 0-based indices into this same track's `points` array (see `<FsInfo
// track_idx>` in parse-track.ts) — not a separate coordinate list — which is what lets a
// turnpoint reuse the map/barogram hover identity #14 built (see show-flight-track/
// track-hover.ts) instead of needing its own proximity matching. Drawn on the map as one
// ordered polyline through every index in turn.
export type LineScoringGeometry = ScoringGeometryBase & {
  shape: 'line'
  kind: LineScoringGeometryKind
  turnpointIndices: number[]
}

// A triangle's own KML turnpoint table always has 5 rows (A-E), in flight order: A and E are
// the connector's two ends, B/C/D are the loop's three distinct vertices, and the loop closes
// back onto B. `turnpointIndices` keeps that same A-E order (used for the summary table and
// hover identity, like `LineScoringGeometry` above); `loopIndices`/`connectorIndices` are the
// same 5 indices regrouped by what the map actually draws two of — a closed triangle and a
// straight connecting segment — rather than one continuous path (see parse-track.ts's
// parseTriangleGeometry and track-map.tsx's scoringLineCoordinates).
export type TriangleScoringGeometry = ScoringGeometryBase & {
  shape: 'triangle'
  kind: TriangleScoringGeometryKind
  turnpointIndices: number[]
  loopIndices: [number, number, number]
  connectorIndices: [number, number]
}

// A union, not one shape with optional loop/connector fields: a line geometry drawing as one
// polyline and a triangle drawing as loop-plus-connector are genuinely different things to
// render, and an optional-field version would let a "line" carry loop/connector data (or a
// "triangle" carry none) that every consumer would still have to guard against by hand.
export type ScoringGeometry = LineScoringGeometry | TriangleScoringGeometry

// A geometry's parse outcome, one of three states — never just two:
//   - `ScoringGeometry`: parsed successfully.
//   - `null`: confirmed absent (placemark missing, a metadata-only stub, or degenerate/
//     zero-length) — a flight that genuinely has no out-and-return, say.
//   - `'unparseable'`: scoring markup this parser doesn't recognise. Distinguishable from
//     `null` on purpose — collapsing this into `null` would make a parser bug that mangles
//     unfamiliar markup look identical to a flight that legitimately lacks the geometry, the
//     exact confident-wrong-"not available" failure this repo has shipped five times (#25,
//     #6, #32, #8, and — before this type existed — an earlier version of this branch, which
//     threw `parseTrack` itself over exactly this instead of containing it). See
//     parse-track.ts's parseScoringGeometries.
export type ScoringGeometryResult = ScoringGeometry | null | 'unparseable'

export type Track = {
  tripId: number
  points: TrackPoint[]
  stats: TrackStatsResult
  scoring: Record<ScoringGeometryKind, ScoringGeometryResult>
}

export type TrackIndexEntry = {
  tripId: number
  updatedAt: string
}

export type Country = {
  countryId: number
  name: string
}

// Registered pilots and clubs per country, keyed by `country_id`, from a=3. A country absent
// from `clubs` has no clubs; absent from `pilots` has no registered pilot entry.
export type CountryCounts = {
  pilots: Map<number, number>
  clubs: Map<number, number>
}

// From `a=25` (see docs/flightlog-api.md): despite the column heading flightlog.org itself
// renders and despite this app's own earlier misreading of it (#66), the second `<td>` is the
// club's MEMBER count, not a flight count — confirmed against `a=26`'s own explicit `Members`
// field and that page's roster row count, both of which match this number exactly for every
// club sampled (Voss: 1271/1271/1271, Oslo: 677/677/677). No cheap source of a genuine
// per-club flight total exists anywhere already fetched; `rqtid=1` sums to one (Voss: 10309),
// but only via a second, per-club request this app's country page — up to 91 clubs for Norway
// alone — deliberately does not make (see getClubs's own doc comment and #4/#29).
export type Club = {
  clubId: number
  name: string
  memberCount: number
}

// From `a=26` (see docs/flightlog-api.md): every field the club-detail info table renders,
// each one optional except `memberCount` — "Link to more info" and "Coordinates" are each
// confirmed absent on at least one real club (Oslo has no Coordinates row at all; a club with
// no external site has no "Link to more info" row) — see parse-club-detail.ts. `description`
// is optional here for type-shape consistency with the others (its own value can be `null`
// after multi-line normalisation), but `Description` itself is one of parse-club-detail.ts's
// REQUIRED_LABELS: it is present on every sampled fixture, including the zero-member one, and
// the parser throws rather than returning a club without it. `name` comes from the page's own
// breadcrumb, not a labelled row.
export type ClubDetail = {
  clubId: number
  name: string
  memberCount: number
  coordinatesText: string | null
  mapUrl: string | null
  description: string | null
  linkUrl: string | null
  createdAt: string | null
  updatedAt: string | null
}

// A row from `a=26`'s own member roster table (same page as ClubDetail above, not a second
// fetch) — the only source in this app that ties a club member to a `user_id`. See
// parse-club-roster.ts.
export type ClubMember = {
  userId: number
  name: string
}

// A row from `rqtid=1`'s per-pilot stats table — name only, no `user_id` (see
// docs/flightlog-api.md's "THE JOIN" reasoning: flightlog.org itself has no reliable way to
// key this by pilot, only by display name). Resolving a row to a `ClubMember.userId` is a
// separate, explicit step (see resolve-stats-pilots.ts) — never done inside this type or its
// parser, so "unresolved" stays a visible state rather than something a parser could
// silently paper over.
export type ClubPilotStats = {
  name: string
  flights: number
  distanceKm: number
  hours: number
}

export type Region = {
  regionId: number
  name: string
  countryId: number
}

// Carries all 10 fields rqtid=11 returns (see docs/flightlog-api.md) rather than trimming —
// unlike rqtid=9/countries and rqtid=10/regions, rqtid=11 has no createdby/timestamp metadata
// cruft to strip in the first place; every field it returns is something a server-side
// consumer plausibly needs (lat/lon for a map, wind/altitude for filtering, region/subregion
// for grouping). #38 owns the client-payload question and can trim further from here.
export type Takeoff = {
  takeoffId: number
  name: string
  lat: number
  lon: number
  // Confirmed (Norway, 6012 rows): integer, range 0-255, 166 distinct values, heavily skewed
  // rather than evenly spread (3017/6012 rows fall in 0-31 alone; 0 is 991 rows, 255 is 366; 90
  // of the 256 possible values never appear) — an 8-bit bitmask, not a single compass point (see
  // docs/flightlog-api.md for the full reasoning). Bit-to-direction mapping pinned in #43 — use
  // decodeWindDirections/windIncludesDirection from ./wind, don't re-derive it here.
  wind: number
  countryId: number
  regionId: number
  subregionId: number
  altitude: number
  altitudeDiff: number
}

// Deliberately not the `Pilot` type: a search result carries no club (the a=114 response
// never renders one), and reusing `Pilot` with `club` hardcoded to `null` would claim
// knowledge ("this pilot has no club") the response never actually gives.
export type PilotSearchResult = {
  userId: number
  name: string
  country: string
}

// a=22's "Siterecord" row: the best distance ever flown from this takeoff, per discipline —
// PG, HG, HG2 (tandem hang glider), PPG (powered paraglider), PHG (powered hang glider). Its
// link carries a `trip_id` but no `user_id` (unlike a=42's flight rows), so a pilot name here
// is text, not a follow target — see parse-takeoff-detail.ts's own doc comment.
export type SiteRecordClass = 'PG' | 'HG' | 'HG2' | 'PPG' | 'PHG'

export type SiteRecord = {
  recordClass: SiteRecordClass
  pilotName: string
  distanceKm: number
  tripId: number
}

// #11's takeoff detail page, from `a=22&country_id=N&start_id=M`. `description` is upstream
// free HTML rendered as plain text (see parse-takeoff-detail.ts for why), `region`/`altitude`/
// `linkUrl`/`createdAt`/`updatedAt` are all optional — flightlog.org renders each of them only
// when the takeoff record actually has a value, and `createdAt` in particular carries a
// `0000-00-00 00:00:00` placeholder for "never recorded", normalised to null here rather than
// rendered as a fake date.
export type TakeoffDetail = {
  takeoffId: number
  name: string
  region: string | null
  altitude: string | null
  description: string | null
  linkUrl: string | null
  createdAt: string | null
  updatedAt: string | null
  siteRecords: SiteRecord[]
}

// #215's flight detail page, from `a=34&trip_id=N` — flightlog.org's own plain data table for a
// flight, tracked or not (unlike `TrackStats`, this carries no dependency on a GPS track ever
// having been uploaded). `takeoffRef`/`glider`/`duration`/`distanceKm` reuse the exact field
// names/types `Flight` (below) already uses for the same concepts — same meaning, so same name
// — but `date` is NOT `Flight.date`'s bare-date shape: this page's own `Date` row carries a
// `YYYY-MM-DD HH:MM` timestamp when a track's own start time was logged, or a bare `YYYY-MM-DD`
// otherwise (see parse-flight-detail.ts), a different format from a different `a=` page, kept
// as its own field rather than silently coerced to match. `maxAltitude` stays free text (e.g.
// `2608 meters above sea-level`), mirroring `TakeoffDetail.altitude`'s own convention, rather
// than parsed into a bare number this app has no other use for yet.
export type FlightDetail = {
  tripId: number
  date: string | null
  country: string | null
  takeoff: string | null
  takeoffRef: TakeoffRef | null
  glider: string | null
  duration: string | null
  distanceKm: number | null
  maxAltitude: string | null
  description: string | null
  takeoffType: string | null
  // Read from the page's breadcrumb (`Pilots/Clubs -> <pilot>`), not the results table; null when
  // the breadcrumb is absent or malformed.
  pilot: { name: string; userId: number } | null
}

// A single row from a=42 (flights at a takeoff), current year only — see takeoff-flights.ts
// for why this app never chases `a=42`'s own year/offset pagination further. `date` and
// `timeOfDay` are both carried even though #11's own field list only calls out "time of day":
// the table groups flights under a date header per day, so dropping the date here would make
// a whole year's worth of flights unreadable as anything but a flat list of times.
export type TakeoffFlight = {
  tripId: number
  userId: number
  pilotName: string
  club: string | null
  glider: string | null
  duration: string | null
  distanceKm: number | null
  note: string | null
  date: string | null
  timeOfDay: string | null
}
