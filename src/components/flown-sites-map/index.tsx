'use client'

import { classes } from '@/lib/classes'
import { useEffect, useMemo, useRef } from 'react'
import { LngLatBounds, MapLibreMap, NavigationControl, Popup, type MapGeoJSONFeature, type MapMouseEvent } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { MapFrame } from '@/components/map-frame'
import { MapUnavailable } from '@/components/map-placeholder'
import { useContentStable } from '@/lib/maplibre/use-content-stable'
import { useCreateMap } from '@/lib/maplibre/use-create-map'
import { osmRasterStyle } from '@/lib/maplibre/osm-raster-style'
import { pluralize } from '@/lib/text/pluralize'
import { nearestWorldCopy } from '@/lib/maplibre/nearest-world-copy'
import { isMapDebugEnabled } from '@/lib/maplibre/map-debug'
import { buildFlownSitesGeoJSON, type FlownSiteMarker, type FlownSiteProperties, type FlownSitesGeoJSON } from './build-flown-sites-geojson'
import { FLOWN_SITES_SOURCE_ID, FLOWN_SITES_LAYER_ID } from './site-layer-ids'

export { FLOWN_SITES_SOURCE_ID, FLOWN_SITES_LAYER_ID }

declare global {
  interface Window {
    // Same mechanism takeoffs-map/index.tsx and track-map.tsx already use — no test runner in
    // this repo drives a real GL context, so scripts/verify-flown-sites.mts needs a handle on
    // the live map to assert source/marker state directly rather than trust a screenshot alone.
    __flownSitesMap?: MapLibreMap
    __flownSitesMapData?: FlownSitesGeoJSON
  }
}

type FlownSitesMapProps = {
  sites: FlownSiteMarker[]
  className?: string
}

const DEFAULT_SIZE_CLASSES = 'h-[60vh] w-full'

function siteBounds(geojson: FlownSitesGeoJSON): LngLatBounds | null {
  if (geojson.features.length === 0) return null
  const first = geojson.features[0]!.geometry.coordinates
  return geojson.features.reduce((bounds, feature) => bounds.extend(feature.geometry.coordinates), new LngLatBounds(first, first))
}

function siteFeaturesAt(map: MapLibreMap, event: MapMouseEvent): MapGeoJSONFeature[] {
  return map.queryRenderedFeatures(event.point, { layers: [FLOWN_SITES_LAYER_ID] })
}

// Sites sharing exact coordinates never separate at any zoom, so one click can hit several
// features, and the same site can come back more than once.
function uniqueSites(features: MapGeoJSONFeature[]): FlownSiteProperties[] {
  const sitesByKey = new Map<string, FlownSiteProperties>()
  for (const { properties } of features) {
    const key = `${properties.countryId}:${properties.takeoffId}`
    if (sitesByKey.has(key)) continue
    sitesByKey.set(key, {
      takeoffId: Number(properties.takeoffId),
      countryId: Number(properties.countryId),
      name: String(properties.name ?? ''),
      flightCount: Number(properties.flightCount ?? 0),
    })
  }
  return [...sitesByKey.values()]
}

function pointCoordinates(feature: MapGeoJSONFeature): [number, number] {
  const geometry = feature.geometry as { type: 'Point'; coordinates: [number, number] }
  return geometry.coordinates
}

// Same escape-via-real-DOM-nodes reasoning as takeoffs-map's buildSitePopupContent: a site
// name is upstream flightlog.org content, not something this app controls the shape of.
export function buildFlownSitePopupContent(sites: FlownSiteProperties[]): HTMLElement {
  const container = document.createElement('div')
  container.className = 'flex flex-col gap-2 text-sm'
  for (const { name, flightCount } of sites) {
    const row = document.createElement('div')
    row.className = 'flex flex-col gap-0.5'
    const title = document.createElement('span')
    title.className = 'font-semibold'
    title.textContent = name
    const count = document.createElement('span')
    count.className = 'opacity-70'
    count.textContent = pluralize(flightCount, 'flight')
    row.append(title, count)
    container.append(row)
  }
  return container
}

function addSiteMarkers(map: MapLibreMap, geojson: FlownSitesGeoJSON): void {
  if (map.getSource(FLOWN_SITES_SOURCE_ID)) return

  map.addSource(FLOWN_SITES_SOURCE_ID, { type: 'geojson', data: geojson })
  map.addLayer({
    id: FLOWN_SITES_LAYER_ID,
    type: 'circle',
    source: FLOWN_SITES_SOURCE_ID,
    paint: { 'circle-radius': 7, 'circle-color': '#16a34a', 'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff' },
  })
}

function wireSitePopups(map: MapLibreMap): void {
  map.on('click', FLOWN_SITES_LAYER_ID, (event) => {
    const features = siteFeaturesAt(map, event)
    if (features.length === 0) return
    new Popup()
      .setLngLat(nearestWorldCopy(pointCoordinates(features[0]!), event.lngLat.lng))
      .setDOMContent(buildFlownSitePopupContent(uniqueSites(features)))
      .addTo(map)
  })
}

function wireHoverCursor(map: MapLibreMap): void {
  map.on('mouseenter', FLOWN_SITES_LAYER_ID, () => {
    map.getCanvas().style.cursor = 'pointer'
  })
  map.on('mouseleave', FLOWN_SITES_LAYER_ID, () => {
    map.getCanvas().style.cursor = ''
  })
}

// #76's flown-sites map: one marker per distinct site a pilot has launched from — deliberately
// simpler than components/takeoffs-map (no clustering, no wind rays, no popup detail link): a
// pilot's own site count is tens, not thousands, and there is no per-country detail page for
// this marker to link to. Mounted only when `sites` is non-empty (see the caller,
// browse-flown-sites-map/index.tsx, for why: an empty map presented as truth is exactly what
// #76's acceptance criteria rule out for the zero-matched-with-unmatched case) — this component
// itself doesn't special-case zero sites, since it is never asked to render that state.
export function FlownSitesMap({ sites, className }: FlownSitesMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const stableSites = useContentStable(sites)
  const geojson = useMemo(() => buildFlownSitesGeoJSON(stableSites), [stableSites])
  const { createMap, isMapUnavailable } = useCreateMap('FlownSitesMap')
  const sizeClasses = className ?? DEFAULT_SIZE_CLASSES

  useEffect(() => {
    const container = containerRef.current
    const bounds = siteBounds(geojson)
    if (!container || mapRef.current || !bounds) return

    const map = createMap({
      container,
      style: osmRasterStyle(),
      bounds,
      fitBoundsOptions: { padding: 32, maxZoom: 12 },
    })
    if (!map) return
    mapRef.current = map

    // See map-debug.ts's own doc comment for why this is a query param, not a NODE_ENV gate.
    if (isMapDebugEnabled()) {
      window.__flownSitesMap = map
      window.__flownSitesMapData = geojson
    }

    map.addControl(new NavigationControl())

    map.on('error', (event) => {
      console.error('[FlownSitesMap]', event.error?.message ?? event)
    })

    const addLayers = () => {
      addSiteMarkers(map, geojson)
      wireSitePopups(map)
      wireHoverCursor(map)
    }

    if (map.isStyleLoaded()) addLayers()
    else map.once('style.load', addLayers)

    return () => {
      map.remove()
      mapRef.current = null
      if (window.__flownSitesMap === map) {
        window.__flownSitesMap = undefined
        window.__flownSitesMapData = undefined
      }
    }
  }, [geojson, createMap])

  return (
    <MapFrame>
      {isMapUnavailable ? (
        <MapUnavailable className={sizeClasses} />
      ) : (
        <div ref={containerRef} className={classes(sizeClasses, 'overflow-hidden rounded-md')} />
      )}
    </MapFrame>
  )
}
