import { describe, expect, it } from 'vitest'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { pointCoordinates } from './point-coordinates'

describe('pointCoordinates', () => {
  it('returns the [lng, lat] of a Point feature', () => {
    const feature = { geometry: { type: 'Point', coordinates: [8.5, 46.2] } } as unknown as MapGeoJSONFeature

    expect(pointCoordinates(feature)).toEqual([8.5, 46.2])
  })
})
