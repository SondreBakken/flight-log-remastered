import { chromium, type Page } from 'playwright'
import {
  SITES_SOURCE_ID,
  CLUSTER_LAYER_ID,
  UNCLUSTERED_NONE_LAYER_ID,
  UNCLUSTERED_ALL_LAYER_ID,
  UNCLUSTERED_SOME_LAYER_ID,
  WIND_RAY_LAYER_ID,
} from '../src/components/takeoffs-map/site-layer-ids'
import { pluralize } from '../src/lib/text/pluralize'
import { RAY_MIN_ZOOM, type TakeoffSiteFeature } from '../src/components/takeoffs-map/build-takeoffs-geojson'
import { TAKEOFF_ROW_COUNT_EXPECTATIONS } from './lib/curated-country-expectations'
import { formatRange, inRange } from './lib/range'
import { isSignedOutFollowsConsoleError, isSignedOutFollowsResponse } from './lib/signed-out-follows'
import { createReporter } from './lib/verify-report'
import { probeHandleWithoutParam, waitForCondition, waitForMapSettled } from './lib/verify-settle'

// #10's end-to-end proof that a green build proves nothing about a map in this repo — that has
// literally happened here (a clean build once coexisted with a completely blank one, see
// verify-map.mts's own history). This drives a REAL browser against the prerendered takeoffs
// route and asserts on live MapLibre state via window.__takeoffsMap/__takeoffsMapData (see
// takeoffs-map.tsx's own doc comment on why that handle exists — there's no test runner in
// this repo driving a real GL context). Run against `pnpm run build && pnpm run start`, never
// `pnpm dev` — same reason verify-takeoffs.mts gives: the takeoffs dataset this page fetches
// only exists as a prerendered artifact after a real build.
//
// The "Map" button clicked below already exists in the PRERENDERED HTML, so it is visible before
// React listens. A click before hydrateRoot is lost, never replayed. The "N takeoffs" count only
// renders after a client fetch succeeds, so clickMapOnceCountAppears waits for it before its
// single click. The settle condition below (the map instance existing AND its source finished
// loading) is what rules out a false positive off the static shell, not the click itself.
//
// `?__verifyMap` opts into takeoffs-map.tsx's window.__takeoffsMap/__takeoffsMapData debug
// handles — see that file's own doc comment on isMapDebugEnabled for why this is a runtime
// query param, not the NODE_ENV gate track-map.tsx uses: `next start` always runs in
// production, unconditionally, which is exactly the mode this route has to be tested under.
const url = process.argv[2] ?? 'http://localhost:3000/countries/160/takeoffs?__verifyMap'
const appOrigin = new URL(url).origin

// This page's data comes from a REAL BUILD's LIVE fetch of flightlog.org (same as
// check-takeoffs-prerender.mts and verify-takeoffs.mts), not from fixtures/takeoffs-160.html
// directly — see docs/testing.md's "Frozen pins vs. live pins" section for the general rule; bands,
// not exact counts, still wide enough to fail hard for an empty, near-empty, or still-corrupt
// source (see hasKnownLocation in src/lib/flightlog/has-known-location.ts for what "corrupt"
// means here).
//
// TOTAL_TAKEOFF_COUNT_RANGE is imported, shared verbatim with check-takeoffs-prerender.mts and
// verify-takeoffs.mts — all three bound the same real-world quantity (Norway's live takeoff
// count), so it is declared once (scripts/lib/curated-country-expectations.ts) rather than
// copy-pasted three times with a comment asserting the copies agree (#55). Asserted below
// against excludedCount + plottedCount, not plottedCount alone — that sum IS the total
// (build-takeoffs-geojson.ts's own arithmetic: `excludedCount: takeoffs.length - located.length,
// plottedCount: located.length`), so this is the only assertion in this file that reads the
// total at all. Without it, excludedCount and plottedCount could each independently land in
// their own band while implying an impossible total (e.g. excluded at its ceiling and plotted
// at ITS ceiling summing past TOTAL_TAKEOFF_COUNT_RANGE's own ceiling) and nothing here would
// notice. EXCLUDED_TAKEOFF_COUNT_RANGE is its own band, not derived from the total: corrupt-
// coordinate takeoffs are a subset that can grow at a different rate than the whole (a
// newly-logged takeoff is corrupt or it isn't, independent of how many other takeoffs got
// logged alongside it), so pinning it to the fixture's observed 1955 ± comparable headroom is
// the honest band, not one algebraically forced to agree with the total.
const NORWAY_COUNTRY_ID = 160
const TOTAL_TAKEOFF_COUNT_RANGE = TAKEOFF_ROW_COUNT_EXPECTATIONS.find((e) => e.countryId === NORWAY_COUNTRY_ID)!.rowCountRange
const EXCLUDED_TAKEOFF_COUNT_RANGE = [1700, 2600] as const

const { report, finish } = createReporter()

// Bounds in degrees. A site closer to another than the 50px cluster radius at zoom 9 (at most
// 0.069 deg lon and 0.036 deg lat) always clusters at zoom 9, so a site with no neighbour within
// 0.2 x 0.1 deg is certain to render individually there.
const ISOLATION_LON = 0.2
const ISOLATION_LAT = 0.1
// At zoom 12 one pixel spans about 0.0000858 deg lon (360 / (512 * 2^12)) and half that in lat at
// 60N, so these bounds keep a pair at most about 41px apart, inside the 50px cluster radius.
const DENSE_PAIR_LON = 0.005
const DENSE_PAIR_LAT = 0.0025
// A ray is 24px long, so a ray box inset by 30px keeps out rays whose site sits just outside the viewport.
const VIEWPORT = { width: 1400, height: 1000 }
const RAY_INSET_PX = 30
const RAY_QUERY_BOX = [
  [RAY_INSET_PX, RAY_INSET_PX],
  [VIEWPORT.width - RAY_INSET_PX, VIEWPORT.height - RAY_INSET_PX],
] as [[number, number], [number, number]]

function isIsolatedSite(site: TakeoffSiteFeature, sites: TakeoffSiteFeature[]): boolean {
  const [lon, lat] = site.geometry.coordinates
  return !sites.some((other) => {
    if (other === site) return false
    const [otherLon, otherLat] = other.geometry.coordinates
    return Math.abs(otherLon - lon) < ISOLATION_LON && Math.abs(otherLat - lat) < ISOLATION_LAT
  })
}

function findDensePair(someSites: TakeoffSiteFeature[]): [TakeoffSiteFeature, TakeoffSiteFeature] | null {
  const byLon = [...someSites].sort((a, b) => a.geometry.coordinates[0] - b.geometry.coordinates[0])
  for (const [index, site] of byLon.entries()) {
    const [lon, lat] = site.geometry.coordinates
    for (const other of byLon.slice(index + 1)) {
      const [otherLon, otherLat] = other.geometry.coordinates
      if (otherLon - lon >= DENSE_PAIR_LON) break
      if (Math.abs(otherLat - lat) < DENSE_PAIR_LAT) return [site, other]
    }
  }
  return null
}

// False when the count never appears (the page did not hydrate or its takeoffs request failed):
// nothing is clicked then. The regex stays inline because only the predicate's source reaches the page.
async function clickMapOnceCountAppears(page: Page): Promise<boolean> {
  const countAppeared = await waitForCondition(page, () => /\d+ takeoffs/.test(document.body.textContent ?? ''), 20000)
  if (!countAppeared) return false
  const mapButton = page.getByRole('button', { name: 'Map' })
  await mapButton.waitFor({ state: 'visible', timeout: 20000 })
  await mapButton.click()
  return true
}

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: VIEWPORT })
const badResponses: string[] = []
const pageErrors: string[] = []
// MapLibre routes its own 'error' events (source/tile/style failures — the exact class of
// silent GeoJSON-never-loaded failure this whole script exists for, see takeoffs-map.tsx's own
// `map.on('error', ...)` handler) through console.error, not pageerror. Without this, that
// channel is invisible to this script even though the app code already logs to it.
const consoleErrors: string[] = []
page.on('response', (r) => {
  if (r.status() >= 400 && !isSignedOutFollowsResponse({ status: r.status(), url: r.url() }, appOrigin)) badResponses.push(`${r.status()} ${r.url()}`)
})
page.on('pageerror', (e) => pageErrors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error' && !isSignedOutFollowsConsoleError({ text: m.text(), locationUrl: m.location().url }, appOrigin)) consoleErrors.push(m.text())
})

// #47 review gap: only the `?__verifyMap` URL above was ever exercised end-to-end, so nothing
// pinned the gate's NEGATIVE direction — that window.__takeoffsMap stays undefined on an
// ORDINARY navigation, without the param. A call site degraded to `if (true)` (see
// takeoffs-map.tsx) would have stayed green through this whole script and every other check in
// the repo, since every one of them sends the param. A page that renders no canvas is a FAIL, not
// a pass: the handle is vacuously undefined there. Runs first, in its own throwaway page, so
// it cannot leave state the main run below depends on.
const baseUrl = url.split('?')[0]
const negativePage = await browser.newPage({ viewport: VIEWPORT })
await negativePage.goto(baseUrl, { waitUntil: 'domcontentloaded' })
let negativeCountMissing = false
const negativeProbe = await probeHandleWithoutParam(negativePage, {
  handle: '__takeoffsMap',
  waitForRender: async () => {
    negativeCountMissing = !(await clickMapOnceCountAppears(negativePage))
    if (negativeCountMissing) throw new Error('the fetched takeoffs count never appeared')
    await negativePage.waitForSelector('.maplibregl-canvas', { timeout: 20000 })
  },
})
await negativePage.close()
if (negativeProbe === 'never-rendered') {
  report(
    false,
    `the negative probe's page never rendered a map canvas, within the timeout (cannot prove the gate's negative direction on a page that never rendered)${
      negativeCountMissing ? ': the fetched "N takeoffs" count never appeared, so Map was not clicked' : ''
    }`,
  )
} else {
  report(negativeProbe === 'handle-absent', 'window.__takeoffsMap stays undefined on an ordinary navigation without ?__verifyMap (the gate\'s negative direction)')
}

await page.goto(url, { waitUntil: 'domcontentloaded' })

const mapClicked = await clickMapOnceCountAppears(page)
report(
  mapClicked,
  'the fetched "N takeoffs" count appears within the timeout (without it the page has not hydrated or its takeoffs request failed, and Map is not clicked)',
)

if (mapClicked) await page.waitForSelector('.maplibregl-canvas', { timeout: 20000 }).catch(() => {})

// A DEFINITIVE settle condition: the map instance exists AND its sites source has actually
// finished loading — not just "the canvas element is in the DOM," which the raster tile layer
// alone would already satisfy with the GeoJSON source still empty (the exact class of silent
// failure #10's own issue calls out for maplibre-gl v6/Turbopack).
const settled = mapClicked && (await waitForMapSettled(page, { handle: '__takeoffsMap', sourceId: SITES_SOURCE_ID }))
if (mapClicked) report(settled, 'the map settles: window.__takeoffsMap exists and its takeoff-sites source finished loading, within the timeout')

if (settled) {
  const mapData = await page.evaluate(() => window.__takeoffsMapData ?? null)
  if (!mapData) {
    report(false, 'window.__takeoffsMapData is present after settling (it is the data the map was actually built from)')
  } else {
    report(
      inRange(mapData.excludedCount, EXCLUDED_TAKEOFF_COUNT_RANGE),
      `excludedCount falls within the expected ${formatRange(EXCLUDED_TAKEOFF_COUNT_RANGE)} band (got ${mapData.excludedCount})`,
    )
    // excludedCount + plottedCount, not plottedCount alone (see the constant's own doc comment
    // above for why) — this is the only place in this script that reads the total.
    const totalTakeoffCount = mapData.excludedCount + mapData.plottedCount
    report(
      inRange(totalTakeoffCount, TOTAL_TAKEOFF_COUNT_RANGE),
      `excludedCount + plottedCount (${totalTakeoffCount}) falls within the expected ${formatRange(TOTAL_TAKEOFF_COUNT_RANGE)} band for Norway's live takeoff total (excluded ${mapData.excludedCount}, plotted ${mapData.plottedCount})`,
    )
    // Self-consistency, not a second absolute pin: the sites SOURCE and the plottedCount FIELD
    // are two different readings of the same map-build output, taken at the same moment — this
    // catches one disagreeing with the other (say, a source built from a stale or partial list
    // while the count field reports the intended one), a failure shape the band checks above
    // cannot see since both would still land inside the band independently.
    report(
      mapData.sites.features.length === mapData.plottedCount,
      `the sites source carries exactly as many features as plottedCount reports, not a loosened or partial count (plottedCount ${mapData.plottedCount}, features ${mapData.sites.features.length})`,
    )
    // No placeholder, and no corrupt-coordinate row (see hasKnownLocation), ever reaches the
    // plotted set — checked directly against the live feature geometry, not just trusting
    // plottedCount's arithmetic. A real Norwegian/French site is never within a few degrees of
    // Null Island on both axes, and never has exactly one axis at 0.
    const corruptPlotted = mapData.sites.features.filter((f) => {
      const [lon, lat] = f.geometry.coordinates
      return lon === 0 || lat === 0 || (Math.abs(lon) < 5 && Math.abs(lat) < 5)
    })
    report(corruptPlotted.length === 0, `no plotted feature sits at a placeholder or corrupt coordinate (found ${corruptPlotted.length})`)

    // D1: the whole-country opening view must not be blown out by a handful of corrupt
    // coordinates landing in the Gulf of Guinea / North Sea — the bug this script exists to
    // catch rendered at zoom 1.77, Greenland to China, with bounds spanning -1.02 to 78.26 of
    // latitude instead of Norway's real ~39 to ~78 (the exact seven-row fix leaves 39.32 as the
    // real, legitimate low-latitude outlier — see hasKnownLocation's own doc comment). Not
    // pinned to an exact zoom/bounds figure (viewport size and padding could reasonably change
    // that), but a corrupt-bounds regression would fail these by a wide margin, not a rounding one.
    const initialView = await page.evaluate(() => {
      const bounds = window.__takeoffsMap!.getBounds()
      return { south: bounds.getSouth(), zoom: window.__takeoffsMap!.getZoom() }
    })
    report(
      initialView.south > 30,
      `the opening view's southern edge stays well clear of the Gulf of Guinea / Null Island (south edge is ${initialView.south.toFixed(2)}°, expected > 30°)`,
    )
    // Threshold at 2, not tighter: the fixture still carries longitude corruption D1 didn't
    // scope in (e.g. a takeoff with a real-looking but wrong lon=71.24, roughly Novaya Zemlya),
    // which legitimately widens the fitted view beyond what a clean Norway-only bbox would need
    // — so 2 is chosen to clearly separate the reported 1.77 world-scale bug from a real fix,
    // not to assert a precise "correct" zoom this script hasn't independently derived.
    report(
      initialView.zoom > 2,
      `the opening view is a real country-scale zoom, not the ~1.77 world-scale zoom the corrupt-bounds bug produced (got zoom ${initialView.zoom.toFixed(2)})`,
    )

    // The excluded count is not just computed — it must be VISIBLE, per #12/#10's shared rule
    // that excluding is fine, doing it silently is not. Checked against mapData's own numbers,
    // not a second absolute pin: this assertion's job is "the legend isn't lying about internal
    // state," which the band checks above already established is itself in a sane range — a
    // legend rendering NEITHER pattern at all (an empty string search below) still fails, which
    // is what actually enforces "not silent."
    const legendText = await page.evaluate(() => document.body.textContent ?? '')
    const plottedText = `${pluralize(mapData.plottedCount, 'takeoff')} plotted`
    report(
      legendText.includes(`${mapData.excludedCount} excluded`) && legendText.includes(plottedText),
      `the excluded/plotted counts are rendered as VISIBLE text on the page, matching mapData exactly, not just tracked internally (looked for "${plottedText}" and "${mapData.excludedCount} excluded")`,
    )

    // Both deliberate wind categories are real and present in the actual dataset — not a
    // fixture too tame to exercise them.
    const noneFeatures = mapData.sites.features.filter((f) => f.properties.windCategory === 'none')
    const allFeatures = mapData.sites.features.filter((f) => f.properties.windCategory === 'all')
    const someFeatures = mapData.sites.features.filter((f) => f.properties.windCategory === 'some')
    report(noneFeatures.length > 0, `at least one site classifies as "none" (no recorded wind) — got ${noneFeatures.length}`)
    report(allFeatures.length > 0, `at least one site classifies as "all" (every direction) — got ${allFeatures.length}`)
    report(someFeatures.length > 0, `at least one site classifies as "some" (an ordinary directional reading) — got ${someFeatures.length}`)

    // Neither special category ever contributes a ray — a "some"-shaped rendering for either
    // is exactly what #10's issue rules out ("eight arrows" for all, an invented direction for
    // none).
    const noneOrAllIds = new Set([...noneFeatures, ...allFeatures].map((f) => f.properties.takeoffId))
    const raysOnSpecialSites = mapData.rays.features.filter((f) => noneOrAllIds.has(f.properties.takeoffId))
    report(raysOnSpecialSites.length === 0, `no "none" or "all" site contributes a directional ray (found ${raysOnSpecialSites.length})`)
    report(mapData.rays.features.length > 0, `at least one directional ray exists for a "some" site (got ${mapData.rays.features.length})`)
    // Every ray belongs to a real "some" site — the complete converse of the check above.
    const someIds = new Set(someFeatures.map((f) => f.properties.takeoffId))
    const strayRays = mapData.rays.features.filter((f) => !someIds.has(f.properties.takeoffId))
    report(strayRays.length === 0, `every ray belongs to a "some"-category site (found ${strayRays.length} that don't)`)

    // --- clustering: MapLibre's own built-in support, not manual grouping ---
    // At the initial, whole-country view, thousands of nearby sites must bundle into a
    // handful of cluster circles — if clustering were disabled outright, the cluster layer
    // would render nothing (its own filter, `has(point_count)`, only ever matches
    // supercluster-produced features) while the three unclustered layers would each show
    // close to the full plotted set instead.
    const clustersAtOverview = await page.evaluate(
      (layerId) => window.__takeoffsMap!.queryRenderedFeatures(undefined, { layers: [layerId] }).length,
      CLUSTER_LAYER_ID,
    )
    const siteLayers = [UNCLUSTERED_NONE_LAYER_ID, UNCLUSTERED_ALL_LAYER_ID, UNCLUSTERED_SOME_LAYER_ID]
    const unclusteredAtOverview = await page.evaluate(
      (layerIds) => layerIds.flatMap((layerId) => window.__takeoffsMap!.queryRenderedFeatures(undefined, { layers: [layerId] })).length,
      siteLayers,
    )
    report(clustersAtOverview > 0, `clusters actually render at the whole-country overview zoom (got ${clustersAtOverview} cluster features)`)
    // Against mapData.plottedCount (the live figure already validated as in-band above), not a
    // second hardcoded pin — this assertion's job is a proportionality check (most sites
    // cluster), which the live total is the correct denominator for regardless of exactly what
    // it is.
    report(
      unclusteredAtOverview < mapData.plottedCount / 2,
      `most sites are bundled into clusters at the overview zoom, not rendered individually (${unclusteredAtOverview} unclustered features rendered, vs ${mapData.plottedCount} total plotted)`,
    )

    // --- D4: a ray must hold a roughly constant screen size across the zoom band it's
    // visible in, not grow 2x per zoom level (64x from RAY_MIN_ZOOM to 15 for a fixed-degree
    // ray — see build-takeoffs-geojson.ts's own doc comment on rayLengthDegreesAtZoom). Measured
    // as real screen pixels via map.project(), on the SAME live site, at both ends of the band.
    async function rayPixelLengthAt(site: TakeoffSiteFeature, zoom: number): Promise<number> {
      await page.evaluate(
        ({ coordinates, zoom }) => window.__takeoffsMap!.jumpTo({ center: coordinates as [number, number], zoom }),
        { coordinates: site.geometry.coordinates, zoom },
      )
      await page.waitForTimeout(500) // let the source re-query and the layer re-render at the new viewport
      return page.evaluate((layerId) => {
        const [ray] = window.__takeoffsMap!.queryRenderedFeatures(undefined, { layers: [layerId] })
        if (!ray || ray.geometry.type !== 'LineString') return -1
        const [start, end] = ray.geometry.coordinates as [number, number][]
        const a = window.__takeoffsMap!.project(start!)
        const b = window.__takeoffsMap!.project(end!)
        return Math.hypot(a.x - b.x, a.y - b.y)
      }, WIND_RAY_LAYER_ID)
    }

    // Zoom in on a real, live "some"-category site (picked from the actual dataset, not a
    // guessed coordinate) — past clusterMaxZoom, so it must render individually, and past
    // RAY_MIN_ZOOM, so its wind ray(s) must render too.
    // Isolated, so the filter that hides rays of clustered sites cannot hide this one at zoom 9.
    const isolatedSite = someFeatures.find((site) => isIsolatedSite(site, mapData.sites.features))
    report(isolatedSite !== undefined, `a "some" site with no other plotted site within ${ISOLATION_LON} deg lon and ${ISOLATION_LAT} deg lat exists to sample rays at RAY_MIN_ZOOM`)
    const sampleSite = isolatedSite ?? someFeatures[0] // undefined only when there are no "some" sites at all: the FAIL above then names it, and the ray and cluster checks below are skipped
    if (sampleSite) {
      const rayPixelLengthAtMinZoom = await rayPixelLengthAt(sampleSite, RAY_MIN_ZOOM)
      const rayPixelLengthAtZoom15 = await rayPixelLengthAt(sampleSite, 15)

      report(rayPixelLengthAtMinZoom > 0, `a ray renders at RAY_MIN_ZOOM (${RAY_MIN_ZOOM}) on the live sample site (got length ${rayPixelLengthAtMinZoom.toFixed(1)}px)`)
      report(rayPixelLengthAtZoom15 > 0, `a ray renders at zoom 15 on the live sample site (got length ${rayPixelLengthAtZoom15.toFixed(1)}px)`)
      const rayGrowthRatio = rayPixelLengthAtZoom15 / rayPixelLengthAtMinZoom
      report(
        rayGrowthRatio > 0.4 && rayGrowthRatio < 2.5,
        `ray screen length stays roughly constant from zoom ${RAY_MIN_ZOOM} to 15, not a ~64x fixed-degree blowout (${rayPixelLengthAtMinZoom.toFixed(1)}px -> ${rayPixelLengthAtZoom15.toFixed(1)}px, ratio ${rayGrowthRatio.toFixed(2)})`,
      )

      const unclusteredAtSite = await page.evaluate(
        (layerIds) => layerIds.flatMap((layerId) => window.__takeoffsMap!.queryRenderedFeatures(undefined, { layers: [layerId] })).length,
        siteLayers,
      )
      const clustersAtSite = await page.evaluate(
        (layerId) => window.__takeoffsMap!.queryRenderedFeatures(undefined, { layers: [layerId] }).length,
        CLUSTER_LAYER_ID,
      )
      const raysAtSite = await page.evaluate(
        (layerId) => window.__takeoffsMap!.queryRenderedFeatures(undefined, { layers: [layerId] }).length,
        WIND_RAY_LAYER_ID,
      )

      report(unclusteredAtSite > 0, `zoomed in on a real site, individual site markers now render (got ${unclusteredAtSite})`)
      report(clustersAtSite === 0, `zoomed past clusterMaxZoom, nothing renders on the cluster layer any more (got ${clustersAtSite})`)
      report(raysAtSite > 0, `zoomed past the wind-ray minzoom on a real directional site, at least one ray actually renders (got ${raysAtSite})`)
    }

    // --- #421: at zoom 12 two sites closer than the cluster radius bundle into one circle, and
    // the rays of bundled sites must not draw beside it. A ray counts as stray when its site is
    // not one of the sites rendered individually. Rays are only checked inside a 30px inset: a
    // ray is 24px long, so one whose site sits just outside the viewport would otherwise read as
    // stray.
    const densePair = findDensePair(someFeatures)
    report(densePair !== null, `two "some" sites within ${DENSE_PAIR_LON} deg lon and ${DENSE_PAIR_LAT} deg lat exist to exercise a cluster at zoom 12`)
    if (densePair) {
      const [first, second] = densePair
      const midpoint = [
        (first.geometry.coordinates[0] + second.geometry.coordinates[0]) / 2,
        (first.geometry.coordinates[1] + second.geometry.coordinates[1]) / 2,
      ]
      await page.evaluate((center) => window.__takeoffsMap!.jumpTo({ center: center as [number, number], zoom: 12 }), midpoint)
      const loadedAtMidZoom = await waitForCondition(page, () => window.__takeoffsMap!.loaded(), 10000)
      report(loadedAtMidZoom, 'the map finishes loading at zoom 12 on the dense pair')
      await page.waitForTimeout(500) // let the ray filter sync after the new tiles load
      const midZoom = await page.evaluate(
        ({ clusterLayer, siteLayerIds, rayLayer, rayBox }) => {
          const map = window.__takeoffsMap!
          const siteIds = siteLayerIds.flatMap((layerId) => map.queryRenderedFeatures(undefined, { layers: [layerId] }))
          return {
            clusters: map.queryRenderedFeatures(undefined, { layers: [clusterLayer] }).length,
            renderedSiteIds: siteIds.map((feature) => Number(feature.properties.takeoffId)),
            rayIds: map
              .queryRenderedFeatures(rayBox, { layers: [rayLayer] })
              .map((feature) => Number(feature.properties.takeoffId)),
          }
        },
        { clusterLayer: CLUSTER_LAYER_ID, siteLayerIds: siteLayers, rayLayer: WIND_RAY_LAYER_ID, rayBox: RAY_QUERY_BOX },
      )
      report(midZoom.clusters > 0, `the dense pair renders as at least one cluster at zoom 12 (got ${midZoom.clusters}), so the stray-ray check below is not vacuous`)
      const renderedSiteIds = new Set(midZoom.renderedSiteIds)
      const strayRaysAtMidZoom = midZoom.rayIds.filter((takeoffId) => !renderedSiteIds.has(takeoffId))
      report(strayRaysAtMidZoom.length === 0, `no ray renders at zoom 12 for a site hidden inside a cluster (found ${strayRaysAtMidZoom.length}: ${strayRaysAtMidZoom.join(', ') || 'none'})`)
    }
  }
}

report(badResponses.length === 0, `no unexpected 4xx/5xx responses (saw: ${badResponses.length ? badResponses.join('; ') : 'none'})`)
report(pageErrors.length === 0, `no uncaught page errors (saw: ${pageErrors.length ? pageErrors.join('; ') : 'none'})`)
report(consoleErrors.length === 0, `no console errors, including MapLibre's own 'error' events (saw: ${consoleErrors.length ? consoleErrors.join('; ') : 'none'})`)

await browser.close()

finish('sites map browser assertion')
