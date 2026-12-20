import Link from 'next/link'
import { FollowButton } from '@/components/follow-button'
import { EmptyState } from '@/components/empty-state'
import { findSearchQueryRejection, MAX_QUERY_LENGTH } from '@/lib/flightlog/pilot-search'
import type { PilotId, PilotSearchResult } from '@/lib/flightlog/types'

type SearchPilotsProps = {
  query: string
  minLength: number
  // null means "not searched" — no query yet, one still below minLength, or one over MAX_QUERY_LENGTH — distinct
  // from a real zero-match search, which is `[]`. The page decides which this is (see
  // pilots/search/page.tsx) by checking isValidSearchQuery before ever calling searchPilots.
  results: PilotSearchResult[] | null
  // Resolved once server-side by the page (see resolve-viewer-follow-state.ts), scoped to this
  // result set's own userIds.
  isSignedIn: boolean
  followedPilotIds: PilotId[]
}

export default function SearchPilots({ query, minLength, results, isSignedIn, followedPilotIds }: SearchPilotsProps) {
  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Find a pilot</h1>
        <p className="text-sm opacity-70">Search flightlog.org pilots by name.</p>
      </header>
      <SearchForm query={query} />
      <SearchStatus
        query={query}
        minLength={minLength}
        results={results}
        isSignedIn={isSignedIn}
        followedPilotIds={new Set(followedPilotIds)}
      />
    </section>
  )
}

// Plain GET form, no client JS: submitting navigates to ?q=<value>, which the server
// component re-reads from searchParams. A search is one query producing one result set on
// explicit submit, not a per-keystroke lookup, so there is nothing here for a debounce to
// throttle — the query guard (pilot-search.ts) is what stands between a submitted query and
// the network, not timing.
function SearchForm({ query }: { query: string }) {
  return (
    <form action="/pilots/search" method="get" role="search" className="flex gap-2">
      <input
        type="text"
        name="q"
        defaultValue={query}
        placeholder="Pilot name"
        aria-label="Pilot name"
        className="flex-1 rounded border border-frame px-3 py-1.5 text-sm"
      />
      <button
        type="submit"
        className="rounded border border-frame px-3 py-1.5 text-sm"
      >
        Search
      </button>
    </form>
  )
}

function SearchStatus({
  query,
  minLength,
  results,
  isSignedIn,
  followedPilotIds,
}: {
  query: string
  minLength: number
  results: PilotSearchResult[] | null
  isSignedIn: boolean
  followedPilotIds: ReadonlySet<PilotId>
}) {
  if (query.trim() === '') return null

  if (results === null) {
    if (findSearchQueryRejection(query) === 'too-long') {
      return (
        <p className="text-sm opacity-70">
          Shorten your search to at most {MAX_QUERY_LENGTH}{' '}characters.
        </p>
      )
    }

    // #241: an explicit {' '} between {minLength} and "letters" below — SWC's JSX transform (the
    // live app's own bundler) drops the plain space that sat there in source, even though it was
    // on the same line as both neighbours; esbuild (vitest's bundler) does not, which is why that
    // bug shipped invisibly past the test suite. An explicit space child has no such
    // compiler-dependent collapsing to go wrong.
    return (
      <p className="text-sm opacity-70">
        Type at least {minLength}{' '}letters in a row to search (% and _ wildcards don&rsquo;t count).
      </p>
    )
  }

  if (results.length === 0) {
    return <EmptyState>No pilots match &ldquo;{query}&rdquo;.</EmptyState>
  }

  return <ResultsTable results={results} isSignedIn={isSignedIn} followedPilotIds={followedPilotIds} />
}

function ResultsTable({
  results,
  isSignedIn,
  followedPilotIds,
}: {
  results: PilotSearchResult[]
  isSignedIn: boolean
  followedPilotIds: ReadonlySet<PilotId>
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-rule text-left">
            <th className="py-2 pr-4 form-label">Pilot</th>
            <th className="py-2 pr-4 form-label">Country</th>
            <th className="py-2 form-label">Follow</th>
          </tr>
        </thead>
        <tbody>
          {results.map((result) => (
            <tr key={result.userId} className="border-b border-rule">
              <td className="py-2 pr-4">
                <Link className="underline underline-offset-2" href={`/pilots/${result.userId}`}>
                  {result.name}
                </Link>
              </td>
              <td className="py-2 pr-4">{result.country}</td>
              <td className="py-2">
                <FollowButton
                  isFollowed={followedPilotIds.has(result.userId)}
                  isSignedIn={isSignedIn}
                  pilotId={result.userId}
                  variant="compact"
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
