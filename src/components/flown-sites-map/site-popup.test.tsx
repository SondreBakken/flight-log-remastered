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
const BISMO_SOR: FlownSiteMarker = { takeoffId: 16, countryId: 160, name: 'Bismo Sor', lat: 61.6, lon: 8.5, flightCount: 2 }

function renderedFeature({ takeoffId, countryId, name, flightCount, lon, lat }: FlownSiteMarker) {
  return { properties: { takeoffId, countryId, name, flightCount }, geometry: { type: 'Point', coordinates: [lon, lat] } }
}

type ClickHandler = (event: MapMouseEvent) => void
let clickHandlers: Map<string, ClickHandler>
let renderedFeatures: ReturnType<typeof renderedFeature>[]

beforeEach(() => {
  clickHandlers = new Map()
  renderedFeatures = [renderedFeature(BISMO)]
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
      queryRenderedFeatures: vi.fn(() => renderedFeatures),
    })
  } as unknown as typeof MapLibreMap)
})

afterEach(() => {
  vi.mocked(MapLibreMap).mockReset()
  vi.mocked(Popup).mockClear()
})

function clickSiteAt(lng: number, sites: FlownSiteMarker[] = [BISMO]): void {
  render(<FlownSitesMap sites={sites} />)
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

  function popupContent(): HTMLElement {
    const popup = vi.mocked(Popup).mock.results[0]!.value
    return popup.setDOMContent.mock.calls[0][0]
  }

  it('lists every site that shares the clicked coordinates', () => {
    renderedFeatures = [renderedFeature(BISMO), renderedFeature(BISMO_SOR)]

    clickSiteAt(8.5, [BISMO, BISMO_SOR])

    const text = popupContent().textContent
    expect(text).toContain('Bismo3 flights')
    expect(text).toContain('Bismo Sor2 flights')
  })

  it('lists a site once when it is returned several times', () => {
    renderedFeatures = [renderedFeature(BISMO), renderedFeature(BISMO), renderedFeature(BISMO_SOR)]

    clickSiteAt(8.5, [BISMO, BISMO_SOR])

    expect(popupContent().textContent).toBe('Bismo3 flightsBismo Sor2 flights')
  })

  it('shows a single site as its name and a singular count', () => {
    renderedFeatures = [renderedFeature({ ...BISMO, flightCount: 1 })]

    clickSiteAt(8.5)

    expect(popupContent().textContent).toBe('Bismo1 flight')
  })

  it('opens no popup when no site is under the click', () => {
    renderedFeatures = []

    clickSiteAt(8.5)

    expect(Popup).not.toHaveBeenCalled()
  })
})
