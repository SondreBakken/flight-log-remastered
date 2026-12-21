# Flight feed

Seen state lives in the viewer's browser storage; the feed is rebuilt on every load. The seen baseline is captured once per page visit, so a source toggle is not a new visit.

Sources: each followed pilot's recent flights, and each followed takeoff's recent flights (`/api/countries/[countryId]/takeoffs/[takeoffId]/recent-flights`). Both are capped (`MAX_PILOTS_PER_FEED`, `MAX_TAKEOFFS_PER_FEED`) and merged newest first. A trip in more than one source appears once, deduped by trip id before the cut to `FEED_SIZE`: the pilot-sourced entry wins, then the first takeoff by ascending country and takeoff id. A pilot logbook row aggregates same-day, same-glider flights under one trip id while a takeoff lists one row per trip, so a site entry is also dropped when a pilot-sourced entry covers the same pilot and date. A site-sourced entry carries `viaTakeoff` (rendered as "via <takeoff>"), has an unknown track state (rendered "—"), is never new, and writes no watermark or seen-trip state, since its pilot may not be followed. A pilot-sourced entry is also unknown when its year is outside the years whose track index was resolved for that pilot (the newest `MAX_YEARS_PER_PILOT` years of the slice): no track entry there means "not looked up", not "no track".

```mermaid
classDiagram
    class FeedEntry {
        <<ValueObject>>
        +track: TrackState
        +newness: FlightNewness
        +trackedAt: string
        +viaTakeoff: NamedTakeoffRef
    }
    class TrackState {
        <<ValueObject>>
        +value: tracked | untracked | unknown
    }
    class FlightNewness {
        <<ValueObject>>
        +value: string
    }
    class Watermark {
        <<ValueObject>>
        +pilotId: PilotId
        +timestamp: string
    }
    class SeenTrips {
        <<ValueObject>>
        +pilotId: PilotId
        +tripIds: number[]
    }
    FeedEntry --> FlightNewness
    FeedEntry --> TrackState
    FlightNewness ..> Watermark : tracked flights
    FlightNewness ..> SeenTrips : untracked flights, tracked flights at or below the watermark
```

## Code

| Element | Path |
|---|---|
| FeedEntry | src/features/browse-flight-feed/feed.ts |
| TrackState | `TrackState` in src/features/browse-flight-feed/feed.ts |
| FlightNewness | `classifyTrackedNewness` and `classifyUntrackedNewness` in src/features/browse-flight-feed/feed.ts |
| Watermark | src/lib/watermark-store/watermark-ids.ts, src/lib/watermark-store/storage.ts |
| SeenTrips | src/lib/seen-trip-store/seen-trip-ids.ts, src/lib/seen-trip-store/storage.ts |
