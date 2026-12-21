import type { MapGeoJSONFeature } from 'maplibre-gl'

// queryRenderedFeatures's geometry type is a broad GeoJSON union; callers query only layers built
// from a Point source, so this narrows what's already known to be true rather than performing a
// runtime geometry check.
export function pointCoordinates(feature: MapGeoJSONFeature): [number, number] {
  const geometry = feature.geometry as { type: 'Point'; coordinates: [number, number] }
  return geometry.coordinates
}
