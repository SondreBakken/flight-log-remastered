import type { Metadata } from 'next'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import TakeoffDirectory from '@/features/browse-country-takeoffs'
import { CURATED_TAKEOFF_COUNTRY_IDS, parseCuratedCountryId } from '@/lib/flightlog/curated-countries'
import { countryNameFor, getCountries } from '@/lib/flightlog/countries'
import { getRegions } from '@/lib/flightlog/regions'
import { deferToRequestOnFailure } from '@/lib/prerender/defer-to-request-on-failure'

type TakeoffsParams = Promise<{ countryId: string }>

// Same curated set the takeoffs API route serves — a country outside it can never succeed
// against that route (see route.ts's own 404 guard, the replacement for `dynamicParams =
// false`, which Cache Components rejects — see dynamicParams.md), so this page 404s up
// front too rather than rendering a directory that can only ever show a fetch error.
export async function generateStaticParams(): Promise<{ countryId: string }[]> {
  return CURATED_TAKEOFF_COUNTRY_IDS.map((countryId) => ({ countryId: String(countryId) }))
}

// Same parse and getCountries call as TakeoffsDirectoryLoader (shared 'use cache' entry). A failed
// fetch takes the `Country <id>` fallback name: metadata cannot defer to request time.
export async function generateMetadata({ params }: { params: TakeoffsParams }): Promise<Metadata> {
  const id = await parseTakeoffsParams(params)
  return { title: `Takeoffs in ${countryNameFor(await getCountries().catch(() => []), id)}` }
}

// Shared by generateMetadata and TakeoffsPage so the title and the 404 can never parse the id differently.
async function parseTakeoffsParams(params: TakeoffsParams): Promise<number> {
  const { countryId } = await params
  const id = parseCuratedCountryId(countryId)
  if (id === null) notFound()
  return id
}

// #9's directory page, replacing #38's proof-of-mechanism preview — that component's own
// comment said it should be, the moment an input with live filtering showed up (see
// features/browse-country-takeoffs's own doc comment). Exported (like Clubs on the sibling
// /countries/[countryId] route) so the notFound() guard can be exercised directly in
// page.test.tsx without a request context.
//
// Region names: #8's wire payload carries `regionId` but nothing maps it to a name, and
// getRegions had no caller before this. Norway's 29 regions serialise to 1041 bytes as
// `{regionId, name}[]` (measured against the real fixture) — nowhere near the 970 KB that
// made #38 fetch takeoffs as a SEPARATE browser-fetched asset
// (worth its own round trip specifically because embedding that much JSON directly in this
// page's initial HTML would bloat every load of it). At this size that tradeoff doesn't
// apply: calling getRegions here, inside the same generateStaticParams-prerendered page,
// embeds the names directly in the page's own static output — one fewer network request,
// one fewer loading/error state to build and test, for a payload embedding was always going
// to win on. getRegions already had the `use cache`/cacheTag machinery from #8; this is
// its first caller, not a new mechanism.
//
// No `searchParams` read here: #12's `?wind=` used to be parsed server-side, seeded into
// TakeoffDirectory as an initial value — but that pulled searchParams (and therefore Cache
// Components' Suspense-boundary requirement) around the ENTIRE client directory, turning what
// should have been one <select>'s default into a per-request hole covering the whole page
// (measured: 8470 characters of postponed shell, against 0 for this page with the dependency
// removed). TakeoffDirectory already fetches its own takeoff data client-side, so the filtered
// list was never actually part of the static shell either way; it now reads `?wind=` itself,
// client-side, on first render (see its own readWindFilterFromUrl).
//
// The Suspense boundary below exists for a different reason: when the build-time flightlog.org
// fetch fails, TakeoffsDirectoryLoader defers (see deferToRequestOnFailure) and only this
// boundary becomes a request-time hole. With the fetch resolving, the page is still a plain,
// build-time-prerenderable static route for the curated set above. The id parse and its
// notFound() stay outside the boundary so an uncurated id still answers 404.
export default async function TakeoffsPage({ params }: { params: TakeoffsParams }) {
  const id = await parseTakeoffsParams(params)

  return (
    <Suspense fallback={<TakeoffsSkeleton />}>
      <TakeoffsDirectoryLoader countryId={id} />
    </Suspense>
  )
}

// Exported so the fetch and its deferral can be exercised directly in page.test.tsx.
export async function TakeoffsDirectoryLoader({ countryId }: { countryId: number }) {
  const [countries, regions] = await deferToRequestOnFailure(
    Promise.all([getCountries(), getRegions(countryId)]),
  )
  const countryName = countryNameFor(countries, countryId)
  const regionOptions = regions.map((region) => ({ regionId: region.regionId, name: region.name }))

  return <TakeoffDirectory countryId={countryId} countryName={countryName} regions={regionOptions} />
}

function TakeoffsSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <div className="h-8 w-56 animate-pulse rounded bg-black/10 dark:bg-white/10" />
      <div className="h-4 w-40 animate-pulse rounded bg-black/10 dark:bg-white/10" />
      <div className="h-48 animate-pulse rounded bg-black/5 dark:bg-white/5" />
    </div>
  )
}
