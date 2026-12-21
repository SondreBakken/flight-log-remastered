import type { Country, CountryCounts } from '@/lib/flightlog/types'

export type CountryRow = {
  countryId: number
  name: string
  pilots: number
  clubs: number
}

export type CountryListData =
  | { kind: 'ranked'; rows: CountryRow[] }
  | { kind: 'fallback'; countries: Country[] }

function byName(a: Country, b: Country): number {
  return a.name.localeCompare(b.name)
}

function fallbackList(countries: Country[]): CountryListData {
  return { kind: 'fallback', countries: [...countries].sort(byName) }
}

// Join on country_id only and show the rqtid=9 name. When counts are missing, or the join leaves
// no country with clubs (a=3 parsed empty or keyed by ids matching no rqtid=9 country), the
// result is a `fallback` listing every country by name, so unreadable or mis-keyed a=3 data
// never empties the page.
export function buildCountryRows(countries: Country[], counts: CountryCounts | null): CountryListData {
  if (counts === null) return fallbackList(countries)

  const rows = countries
    .map((country) => ({
      ...country,
      pilots: counts.pilots.get(country.countryId) ?? 0,
      clubs: counts.clubs.get(country.countryId) ?? 0,
    }))
    .filter((row) => row.clubs > 0)
    .sort((a, b) => b.pilots - a.pilots || b.clubs - a.clubs || byName(a, b))

  if (rows.length === 0) return fallbackList(countries)

  return { kind: 'ranked', rows }
}
