import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import type { MapMouseEvent } from 'maplibre-gl'
import { MapLibreMap, Popup } from 'maplibre-gl'
import { FlownSitesMap } from './index'
import { FLOWN_SITES_LAYER_ID } from './site-layer-ids'
import type { FlownSiteMarker } from './build-flown-sites-geojson'

vi.mock('maplibre-gl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('maplibre-gl')>()
  return {
    LngLatBounds: actual.LngLatBounds,
    MapLibreMap: vi.fn(),
    NavigationControl: vi.fn(),
    Popup: vi.fn().mockImplementation(function PopupMock(this: unknown) {
      Object.assign(this as object, {
        setLngLat: vi.fn().mockReturnThis(),
        setDOMContent: vi.fn().mockReturnThis(),
        addTo: vi.fn().mockReturnThis(),
      })
    }),
  }
})

const BISMO: FlownSiteMarker = { takeoffId: 15, countryId: 160, name: 'Bismo', lat: 61.6, lon: 8.5, flightCount: 3 }

type ClickHandler = (event: MapMouseEvent) => void
let clickHandlers: Map<string, ClickHandler>

beforeEach(() => {
  clickHandlers = new Map()
  vi.mocked(MapLibreMap).mockImplementation(function LoadedMapMock(this: object) {
    Object.assign(this, {
      addControl: vi.fn(),
      once: vi.fn(),
      remove: vi.fn(),
      getSource: vi.fn(() => undefined),
      addSource: vi.fn(),
      addLayer: vi.fn(),
      getCanvas: vi.fn(() => ({ style: {} })),
      isStyleLoaded: vi.fn(() => true),
      on: vi.fn((event: string, layerId: string, handler: ClickHandler) => {
        if (event === 'click') clickHandlers.set(layerId, handler)
      }),
      queryRenderedFeatures: vi.fn(() => [
        { properties: { name: 'Bismo', flightCount: 3 }, geometry: { type: 'Point', coordinates: [8.5, 61.6] } },
      ]),
    })
  } as unknown as typeof MapLibreMap)
})

afterEach(() => {
  vi.mocked(MapLibreMap).mockReset()
  vi.mocked(Popup).mockClear()
})

function clickSiteAt(lng: number): void {
  render(<FlownSitesMap sites={[BISMO]} />)
  clickHandlers.get(FLOWN_SITES_LAYER_ID)?.({ point: { x: 900, y: 200 }, lngLat: { lng, lat: 61.6 } } as unknown as MapMouseEvent)
}

describe('FlownSitesMap site popup', () => {
  it.each([
    { copy: 'one world east', clickedLng: 368.5, expected: [368.5, 61.6] },
    { copy: 'the canonical copy', clickedLng: 8.5, expected: [8.5, 61.6] },
  ])('opens at the world copy the pilot clicked: $copy', ({ clickedLng, expected }) => {
    clickSiteAt(clickedLng)

    const popup = vi.mocked(Popup).mock.results[0]!.value
    expect(popup.setLngLat).toHaveBeenCalledWith(expected)
  })
})
