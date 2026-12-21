import { Activity } from 'react'
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { MapMouseEvent } from 'maplibre-gl'
import { MapLibreMap, Popup } from 'maplibre-gl'
import { constructedMaps, makeMapConstructionSucceed, makeMapConstructionThrow } from '@/lib/testing/map-construction'
import { buildSitePopupContent, TakeoffsMap, TakeoffsMapLegend, unclusteredCategoryFilter, wireSitePopups } from './index'
import {
  CLUSTER_LAYER_ID,
  RAYS_SOURCE_ID,
  SITES_SOURCE_ID,
  UNCLUSTERED_ALL_LAYER_ID,
  UNCLUSTERED_NONE_LAYER_ID,
  UNCLUSTERED_SOME_LAYER_ID,
  WIND_RAY_LAYER_ID,
} from './site-layer-ids'
import { RAY_MIN_ZOOM, type TakeoffsMapData } from './build-takeoffs-geojson'

// The real TakeoffsMap mounts an actual maplibre-gl MapLibreMap against a canvas — jsdom has no
// WebGL context, so the TakeoffsMap cases below mock `MapLibreMap` to throw or to return a fake
// map. But not everything this file exports needs one: buildSitePopupContent is plain
// DOM, TakeoffsMapLegend is a plain React component that only reads TakeoffsMapData,
// unclusteredCategoryFilter is a pure function building a filter expression, and wireSitePopups
// only needs a fake object shaped like the slice of MapLibreMap it actually calls (`on`)
// plus a mocked `Popup` — none of that needs a real GL context. The
// browser script (scripts/verify-sites-map.mts) is still what proves the map actually renders
// these, but a green `pnpm run check` should not depend on remembering to run that by hand.

// maplibre-gl is CommonJS, so the module's named exports are listed here rather than spread.
vi.mock('maplibre-gl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('maplibre-gl')>()
  return {
    LngLatBounds: actual.LngLatBounds,
    MapLibreMap: vi.fn(),
    NavigationControl: vi.fn(),
    // A real `function`, not an arrow — `new Popup()` needs a constructor, and only a
    // `function`-based mock implementation supports `new`.
    Popup: vi.fn().mockImplementation(function PopupMock(this: unknown) {
      Object.assign(this as object, {
        setLngLat: vi.fn().mockReturnThis(),
        setDOMContent: vi.fn().mockReturnThis(),
        addTo: vi.fn().mockReturnThis(),
      })
    }),
  }
})

describe('buildSitePopupContent', () => {
  it('renders the takeoff name and wind summary as visible text', () => {
    const content = buildSitePopupContent('Bergen', 'Works in N, S', '/countries/160/takeoffs/179')

    expect(content.textContent).toContain('Bergen')
    expect(content.textContent).toContain('Works in N, S')
  })

  // #11: the name is now a real link into the takeoff's own detail page — a plain `<a>`, not
  // `next/link` (see this function's own doc comment on why), so the href alone is what proves
  // the link actually goes to the detail route rather than merely rendering the right text.
  it('links the name to the takeoff detail route', () => {
    const content = buildSitePopupContent('Bergen', 'Works in N, S', '/countries/160/takeoffs/179')

    const link = content.querySelector('a')
    expect(link?.getAttribute('href')).toBe('/countries/160/takeoffs/179')
    expect(link?.textContent).toBe('Bergen')
  })

  // #11 fix round: the single-marker map on a takeoff's own detail page must not link the
  // popup right back to the page the visitor is already reading.
  it('renders plain, non-linked text when detailHref is null (the current-page case)', () => {
    const content = buildSitePopupContent('Bergen', 'Works in N, S', null)

    expect(content.querySelector('a')).toBeNull()
    expect(content.textContent).toContain('Bergen')
  })

  // D2: "popup textContent changed to innerHTML" is one of the six mutations that leaves
  // `pnpm run check` green — a takeoff name is upstream flightlog.org content, not something
  // this app controls the shape of, so an innerHTML assignment would turn a scraped name into
  // an injection sink. Asserting the literal markup never parses into a real element (rather
  // than merely checking the visible text, which an innerHTML assignment would also produce
  // correctly for this exact input) is what actually distinguishes textContent from innerHTML.
  it('never parses a takeoff name as markup, even if it contains an HTML-looking string', () => {
    const maliciousName = '<img src=x onerror="window.__pwned = true">'
    const content = buildSitePopupContent(maliciousName, 'No wind direction recorded', '/countries/160/takeoffs/179')

    expect(content.querySelector('img')).toBeNull()
    expect(content.textContent).toContain(maliciousName)
  })

  it('never parses a wind summary as markup either', () => {
    const content = buildSitePopupContent('Site', '<script>window.__pwned = true</script>', '/countries/160/takeoffs/179')

    expect(content.querySelector('script')).toBeNull()
  })
})

describe('unclusteredCategoryFilter', () => {
  it('excludes clustered points and matches only the given windCategory', () => {
    expect(unclusteredCategoryFilter('all')).toEqual(['all', ['!', ['has', 'point_count']], ['==', ['get', 'windCategory'], 'all']])
  })
})

function mapData(overrides: Partial<TakeoffsMapData>): TakeoffsMapData {
  return {
    sites: { type: 'FeatureCollection', features: [] },
    rays: { type: 'FeatureCollection', features: [] },
    excludedCount: 0,
    plottedCount: 0,
    ...overrides,
  }
}

describe('TakeoffsMapLegend', () => {
  it('always shows the plotted count', () => {
    render(<TakeoffsMapLegend mapData={mapData({ plottedCount: 4064 })} />)

    screen.getByText(/4064 takeoffs plotted/)
  })

  it('reads singular when exactly one takeoff is plotted', () => {
    render(<TakeoffsMapLegend mapData={mapData({ plottedCount: 1 })} />)

    screen.getByText('1 takeoff plotted.')
  })

  // D2: "the legend's excluded count clause deleted" is one of the six mutations that leaves
  // `pnpm run check` green — #12/#10's shared rule is that excluding takeoffs from the map is
  // fine, doing it silently is not. This is the only place that clause is asserted at the unit
  // level; the directory's own index.test.tsx stubs the whole map component out.
  it('shows the excluded count when takeoffs were excluded, visibly, not just tracked internally', () => {
    render(<TakeoffsMapLegend mapData={mapData({ plottedCount: 4057, excludedCount: 1955 })} />)

    screen.getByText(/1955 excluded — no recorded location/)
  })

  it('shows no excluded-count clause when nothing was excluded', () => {
    render(<TakeoffsMapLegend mapData={mapData({ plottedCount: 10, excludedCount: 0 })} />)

    expect(screen.queryByText(/excluded/)).toBeNull()
  })
})

// A fake object shaped like exactly the slice of MapLibreMap wireSitePopups actually calls:
// `on` to register click handlers (captured here whatever the layer argument is, a string or an
// array, instead of really firing through MapLibre's own event system). Like MapLibre's delegated
// layer listener, `click()` puts the rendered features under the click on `event.features`
// (topmost layer first) and fires the captured handlers only when there is at least one.
function fakeMapWithFeatures(
  featuresByLayer: Record<string, Record<string, unknown> | Record<string, unknown>[]>,
  clickedLngLat = { lng: 10, lat: 60 },
): { map: MapLibreMap; click: () => void; on: Mock } {
  const handlers: Array<(event: MapMouseEvent) => void> = []
  const on = vi.fn((event: string, _layers: unknown, handler: (event: MapMouseEvent) => void) => {
    if (event === 'click') handlers.push(handler)
  })
  // Topmost first by render order: some, then all, then none.
  const renderOrder = [UNCLUSTERED_SOME_LAYER_ID, UNCLUSTERED_ALL_LAYER_ID, UNCLUSTERED_NONE_LAYER_ID]
  const map = { on } as unknown as MapLibreMap
  const features = renderOrder
    .filter((id) => id in featuresByLayer)
    .flatMap((id) => [featuresByLayer[id]!].flat())
    .map((properties) => ({ properties, geometry: { type: 'Point', coordinates: [10, 60] } }))
  return {
    map,
    on,
    click: () => {
      if (features.length === 0) return
      handlers.forEach((handler) => handler({ point: { x: 0, y: 0 }, lngLat: clickedLngLat, features } as unknown as MapMouseEvent))
    },
  }
}

function fakeMapWithFeature(
  properties: Record<string, unknown>,
  clickedLngLat = { lng: 10, lat: 60 },
): { map: MapLibreMap; click: () => void } {
  return fakeMapWithFeatures({ [UNCLUSTERED_NONE_LAYER_ID]: properties }, clickedLngLat)
}

describe('wireSitePopups', () => {
  // The exact mutation the review that prompted this test caught: `feature.properties?.takeoffId`
  // swapped for `feature.properties?.regionId` left `tsc`, `eslint` and all 484 tests green,
  // because nothing called this function directly. A feature carrying both a takeoffId AND an
  // unrelated numeric property (regionId) is what actually distinguishes "read the right field"
  // from "read A field."
  it('pins the takeoffId (not some other numeric property) and the given countryId into the popup detail link', () => {
    const { map, click } = fakeMapWithFeature({ name: 'Løten', windSummary: 'x', takeoffId: 179, regionId: 999 })

    wireSitePopups(map, 160)
    click()

    const popupInstance = vi.mocked(Popup).mock.results[0]!.value
    const domContent = popupInstance.setDOMContent.mock.calls[0][0] as HTMLElement
    expect(domContent.querySelector('a')?.getAttribute('href')).toBe('/countries/160/takeoffs/179')
  })

  it('pins the given countryId, not a fixed or swapped one', () => {
    const { map, click } = fakeMapWithFeature({ name: 'Løten', windSummary: 'x', takeoffId: 179 })

    wireSitePopups(map, 203)
    click()

    const popupInstance = vi.mocked(Popup).mock.results[0]!.value
    const domContent = popupInstance.setDOMContent.mock.calls[0][0] as HTMLElement
    expect(domContent.querySelector('a')?.getAttribute('href')).toBe('/countries/203/takeoffs/179')
  })

  // #11 fix round: the single-marker map on a takeoff's own detail page must not link its own
  // popup back to the page the visitor is already on — checked against the real
  // window.location.pathname, not a mode flag passed into this function.
  it('renders plain text, not a self-link, when the popup would point at the current page', () => {
    window.history.pushState(null, '', '/countries/160/takeoffs/179')
    const { map, click } = fakeMapWithFeature({ name: 'Drammen, Solbergåsen', windSummary: 'x', takeoffId: 179 })

    wireSitePopups(map, 160)
    click()

    const popupInstance = vi.mocked(Popup).mock.results[0]!.value
    const domContent = popupInstance.setDOMContent.mock.calls[0][0] as HTMLElement
    expect(domContent.querySelector('a')).toBeNull()
    expect(domContent.textContent).toContain('Drammen, Solbergåsen')

    window.history.pushState(null, '', '/')
  })

  it('still links normally when the popup points somewhere other than the current page', () => {
    window.history.pushState(null, '', '/countries/160/takeoffs')
    const { map, click } = fakeMapWithFeature({ name: 'Drammen, Solbergåsen', windSummary: 'x', takeoffId: 179 })

    wireSitePopups(map, 160)
    click()

    const popupInstance = vi.mocked(Popup).mock.results[0]!.value
    const domContent = popupInstance.setDOMContent.mock.calls[0][0] as HTMLElement
    expect(domContent.querySelector('a')?.getAttribute('href')).toBe('/countries/160/takeoffs/179')

    window.history.pushState(null, '', '/')
  })

  it.each([
    { copy: 'one world east', clickedLngLat: { lng: 370, lat: 60 }, expected: [370, 60] },
    { copy: 'the canonical copy', clickedLngLat: { lng: 10, lat: 60 }, expected: [10, 60] },
  ])('opens the popup at the world copy the visitor clicked: $copy', ({ clickedLngLat, expected }) => {
    const { map, click } = fakeMapWithFeature({ name: 'Løten', windSummary: 'x', takeoffId: 179 }, clickedLngLat)

    wireSitePopups(map, 160)
    click()

    const popupInstance = vi.mocked(Popup).mock.results[0]!.value
    expect(popupInstance.setLngLat).toHaveBeenCalledWith(expected)
  })

  // #47's own review gap, closed directly: a missing or non-numeric takeoffId must never reach
  // a popup linking to /takeoffs/NaN.
  it('never opens a popup when the feature carries no valid takeoffId', () => {
    const { map, click } = fakeMapWithFeature({ name: 'Løten', windSummary: 'x' })
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    wireSitePopups(map, 160)
    click()

    expect(Popup).not.toHaveBeenCalled()
    expect(consoleError).toHaveBeenCalled()
    consoleError.mockRestore()
  })

  function popupContent(): HTMLElement {
    const popupInstance = vi.mocked(Popup).mock.results[0]!.value
    return popupInstance.setDOMContent.mock.calls[0][0] as HTMLElement
  }

  function linkHrefs(content: HTMLElement): (string | null)[] {
    return [...content.querySelectorAll('a')].map((a) => a.getAttribute('href'))
  }

  it('opens one popup listing every site when markers of different wind categories overlap', () => {
    const { map, click } = fakeMapWithFeatures({
      [UNCLUSTERED_NONE_LAYER_ID]: { takeoffId: 1, name: 'A', windSummary: 'x' },
      [UNCLUSTERED_ALL_LAYER_ID]: { takeoffId: 2, name: 'B', windSummary: 'y' },
    })

    wireSitePopups(map, 160)
    click()

    expect(Popup).toHaveBeenCalledTimes(1)
    expect(linkHrefs(popupContent())).toEqual(['/countries/160/takeoffs/2', '/countries/160/takeoffs/1'])
  })

  it('lists every takeoff that shares the clicked coordinates', () => {
    const { map, click } = fakeMapWithFeatures({
      [UNCLUSTERED_NONE_LAYER_ID]: [
        { takeoffId: 2, name: 'Upper', windSummary: 'x' },
        { takeoffId: 1, name: 'Lower', windSummary: 'y' },
      ],
    })

    wireSitePopups(map, 160)
    click()

    expect(Popup).toHaveBeenCalledTimes(1)
    const content = popupContent()
    expect(content.textContent).toContain('Upper')
    expect(content.textContent).toContain('Lower')
    expect(linkHrefs(content)).toEqual(['/countries/160/takeoffs/2', '/countries/160/takeoffs/1'])
  })

  it('lists a takeoff once when it is returned several times', () => {
    const { map, click } = fakeMapWithFeatures({
      [UNCLUSTERED_NONE_LAYER_ID]: [
        { takeoffId: 179, name: 'Løten', windSummary: 'x' },
        { takeoffId: 179, name: 'Løten', windSummary: 'x' },
      ],
    })

    wireSitePopups(map, 160)
    click()

    expect(linkHrefs(popupContent())).toEqual(['/countries/160/takeoffs/179'])
  })

  it('skips a site with no valid takeoffId but still lists the others', () => {
    const { map, click } = fakeMapWithFeatures({
      [UNCLUSTERED_NONE_LAYER_ID]: [
        { name: 'Broken', windSummary: 'x' },
        { takeoffId: 179, name: 'Løten', windSummary: 'y' },
      ],
    })
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    wireSitePopups(map, 160)
    click()

    expect(Popup).toHaveBeenCalledTimes(1)
    expect(linkHrefs(popupContent())).toEqual(['/countries/160/takeoffs/179'])
    expect(consoleError).toHaveBeenCalledTimes(1)
    consoleError.mockRestore()
  })

  it('suppresses the self-link only for the current-page takeoff in a stacked popup', () => {
    window.history.pushState(null, '', '/countries/160/takeoffs/2')
    const { map, click } = fakeMapWithFeatures({
      [UNCLUSTERED_NONE_LAYER_ID]: [
        { takeoffId: 1, name: 'Other', windSummary: 'x' },
        { takeoffId: 2, name: 'Here', windSummary: 'y' },
      ],
    })

    wireSitePopups(map, 160)
    click()

    const content = popupContent()
    expect(linkHrefs(content)).toEqual(['/countries/160/takeoffs/1'])
    expect(content.textContent).toContain('Here')

    window.history.pushState(null, '', '/')
  })

  it('opens one popup when only one of the layers is hit', () => {
    const { map, click } = fakeMapWithFeatures({
      [UNCLUSTERED_ALL_LAYER_ID]: { takeoffId: 2, name: 'B', windSummary: 'y' },
    })

    wireSitePopups(map, 160)
    click()

    expect(Popup).toHaveBeenCalledTimes(1)
  })

  it('registers one click handler over all three site layers', () => {
    const { map, on } = fakeMapWithFeatures({})

    wireSitePopups(map, 160)

    const clickCalls = on.mock.calls.filter(([event]) => event === 'click')
    expect(clickCalls).toHaveLength(1)
    expect(clickCalls[0]![1]).toHaveLength(3)
    expect([...(clickCalls[0]![1] as string[])].sort()).toEqual(
      [UNCLUSTERED_NONE_LAYER_ID, UNCLUSTERED_ALL_LAYER_ID, UNCLUSTERED_SOME_LAYER_ID].sort(),
    )
  })
})

describe('TakeoffsMap', () => {
  const MESSAGE = 'The map cannot be displayed.'
  const LOCATED = [{ takeoffId: 179, name: 'Bergen', lat: 60.4, lon: 5.3, wind: 255 }]
  const legend = <p>Legend node</p>

  afterEach(() => {
    vi.mocked(MapLibreMap).mockReset()
  })

  function silenceConsoleError() {
    return vi.spyOn(console, 'error').mockImplementation(() => {})
  }

  it('shows the message and no legend when construction throws', () => {
    const consoleError = silenceConsoleError()
    makeMapConstructionThrow('Failed to initialize WebGL')

    render(<TakeoffsMap takeoffs={LOCATED} countryId={160} legend={legend} />)

    expect(screen.getByText(MESSAGE)).toBeTruthy()
    expect(screen.queryByText('Legend node')).toBeNull()
    expect(consoleError).toHaveBeenCalledWith('[TakeoffsMap]', expect.any(Error))
    consoleError.mockRestore()
  })

  // #423: an out-of-range lat reaching siteBounds' LngLatBounds.extend threw "Invalid LngLat"
  // inside an effect, outside useCreateMap's try/catch.
  it('mounts without throwing when one takeoff has an out-of-range latitude, constructing the map once', () => {
    makeMapConstructionSucceed()
    const rows = [
      { takeoffId: 1, name: 'Good', lat: 60, lon: 10, wind: 0 },
      { takeoffId: 2, name: 'Swapped', lat: 100.5, lon: 13.7, wind: 0 },
    ]

    expect(() => render(<TakeoffsMap countryId={160} takeoffs={rows} />)).not.toThrow()
    expect(vi.mocked(MapLibreMap)).toHaveBeenCalledTimes(1)
  })

  it('shows the legend and no message when construction succeeds', () => {
    makeMapConstructionSucceed()

    render(<TakeoffsMap takeoffs={LOCATED} countryId={160} legend={legend} />)

    expect(screen.getByText('Legend node')).toBeTruthy()
    expect(screen.queryByText(MESSAGE)).toBeNull()
  })

  it.each([
    ['the default', undefined, 'h-[70vh] w-full'],
    ['a passed className', 'h-64 w-full', 'h-64 w-full'],
  ])('keeps the map size classes on the placeholder: %s', (_label, className, expected) => {
    const consoleError = silenceConsoleError()
    makeMapConstructionThrow('Failed to initialize WebGL')

    render(<TakeoffsMap takeoffs={LOCATED} countryId={160} className={className} />)

    const placeholder = screen.getByText(MESSAGE)
    expect(placeholder.className).toContain(expected)
    expect(placeholder.parentElement?.className).toContain('border-frame')
    consoleError.mockRestore()
  })

  it.each([
    ['no takeoffs', []],
    ['only the 0,0 placeholder location', [{ takeoffId: 1, name: 'Nowhere', lat: 0, lon: 0, wind: 0 }]],
  ])('shows the no-location message, no legend and no map for %s', (_label, takeoffs) => {
    render(<TakeoffsMap takeoffs={takeoffs} countryId={160} legend={legend} />)

    expect(screen.getByText('No takeoffs with a recorded location')).toBeTruthy()
    expect(screen.queryByText('Legend node')).toBeNull()
    expect(vi.mocked(MapLibreMap)).not.toHaveBeenCalled()
  })

  describe('when the data is refreshed', () => {
    it('keeps the map when a new array holds equal content for the same country', () => {
      makeMapConstructionSucceed()
      const { rerender } = render(<TakeoffsMap takeoffs={LOCATED} countryId={160} />)

      rerender(<TakeoffsMap takeoffs={LOCATED.map((entry) => ({ ...entry }))} countryId={160} />)

      expect(vi.mocked(MapLibreMap)).toHaveBeenCalledTimes(1)
      expect(constructedMaps()[0]!.remove).not.toHaveBeenCalled()
    })

    it.each([
      ['a changed wind', [{ ...LOCATED[0]!, wind: 1 }], 160],
      ['a changed countryId with equal takeoffs', LOCATED.map((entry) => ({ ...entry })), 203],
    ])('rebuilds the map for %s', (_label, takeoffs, countryId) => {
      makeMapConstructionSucceed()
      const { rerender } = render(<TakeoffsMap takeoffs={LOCATED} countryId={160} />)

      rerender(<TakeoffsMap takeoffs={takeoffs} countryId={countryId} />)

      expect(vi.mocked(MapLibreMap)).toHaveBeenCalledTimes(2)
      expect(constructedMaps()[0]!.remove).toHaveBeenCalledTimes(1)
    })

    it('removes the map once on unmount after an equal-content rerender', () => {
      makeMapConstructionSucceed()
      const { rerender, unmount } = render(<TakeoffsMap takeoffs={LOCATED} countryId={160} />)
      rerender(<TakeoffsMap takeoffs={LOCATED.map((entry) => ({ ...entry }))} countryId={160} />)

      unmount()

      expect(constructedMaps()[0]!.remove).toHaveBeenCalledTimes(1)
    })

    it('removes the map when hidden in an Activity and builds a second one when shown again', () => {
      makeMapConstructionSucceed()
      const inActivity = (mode: 'visible' | 'hidden', takeoffs: typeof LOCATED) => (
        <Activity mode={mode}>
          <TakeoffsMap takeoffs={takeoffs} countryId={160} />
        </Activity>
      )
      const { rerender } = render(inActivity('visible', LOCATED))
      rerender(inActivity('visible', LOCATED.map((entry) => ({ ...entry }))))

      rerender(inActivity('hidden', LOCATED.map((entry) => ({ ...entry }))))
      expect(constructedMaps()[0]!.remove).toHaveBeenCalledTimes(1)

      rerender(inActivity('visible', LOCATED.map((entry) => ({ ...entry }))))
      expect(vi.mocked(MapLibreMap)).toHaveBeenCalledTimes(2)
    })
  })
})

// A map whose style is already loaded, so addLayers runs at mount. Unlike
// makeMapConstructionSucceed (shared by three maps, "isStyleLoaded answers false"), this one
// records layers and the two-argument `on` handlers (sourcedata, moveend, zoomend) so a test
// can fire them and read back what the ray filter did.
type LoadedMap = {
  addLayer: Mock
  setFilter: Mock
  isSourceLoaded: Mock
  querySourceFeatures: Mock
  handlers: Map<string, Array<(event?: unknown) => void>>
  canvas: { style: { cursor: string } }
  fireLayer: (event: string, layerId: string) => void
}

function fakeLoadedMap(): LoadedMap {
  const layerHandlers = new Map<string, Array<() => void>>()
  const loaded: LoadedMap = {
    addLayer: vi.fn(),
    setFilter: vi.fn(),
    isSourceLoaded: vi.fn(() => true),
    querySourceFeatures: vi.fn(() => []),
    handlers: new Map(),
    canvas: { style: { cursor: '' } },
    fireLayer: (event, layerId) => layerHandlers.get(`${event}:${layerId}`)?.forEach((handler) => handler()),
  }
  vi.mocked(MapLibreMap).mockImplementation(function LoadedMapMock(this: object) {
    Object.assign(this, {
      isStyleLoaded: vi.fn(() => true),
      getSource: vi.fn(() => undefined),
      getZoom: vi.fn(() => 10),
      addSource: vi.fn(),
      addLayer: loaded.addLayer,
      addControl: vi.fn(),
      once: vi.fn(),
      remove: vi.fn(),
      setFilter: loaded.setFilter,
      isSourceLoaded: loaded.isSourceLoaded,
      querySourceFeatures: loaded.querySourceFeatures,
      getCanvas: () => loaded.canvas,
      on: vi.fn((event: string, ...rest: unknown[]) => {
        if (rest.length === 2 && typeof rest[0] === 'string') {
          const key = `${event}:${rest[0]}`
          layerHandlers.set(key, [...(layerHandlers.get(key) ?? []), rest[1] as () => void])
          return
        }
        if (rest.length !== 1) return
        loaded.handlers.set(event, [...(loaded.handlers.get(event) ?? []), rest[0] as () => void])
      }),
    })
  } as unknown as typeof MapLibreMap)
  return loaded
}

const rayFilter = (ids: number[]) => ['in', ['get', 'takeoffId'], ['literal', ids]]
const unclusteredPoint = (takeoffId: number) => ({ properties: { takeoffId } })
const clusterFeature = { properties: { cluster: true, cluster_id: 1, point_count: 2 } }

describe('TakeoffsMap wind rays beside clusters', () => {
  const PAIR = [
    { takeoffId: 1, name: 'A', lat: 60, lon: 10, wind: 128 },
    { takeoffId: 2, name: 'B', lat: 60, lon: 10.005, wind: 128 },
  ]
  const SITES_EVENT = { sourceId: SITES_SOURCE_ID }

  afterEach(() => {
    vi.mocked(MapLibreMap).mockReset()
  })

  function mountPair(takeoffs = PAIR) {
    const map = fakeLoadedMap()
    render(<TakeoffsMap takeoffs={takeoffs} countryId={160} />)
    const fire = (event: string, payload?: unknown) => map.handlers.get(event)!.forEach((handler) => handler(payload))
    const rayLayer = () => map.addLayer.mock.calls.map(([layer]) => layer).find((layer) => layer.id === WIND_RAY_LAYER_ID)
    return { map, fire, rayLayer }
  }

  it('starts with a ray filter that matches no site, and keeps it while the sites are one cluster', () => {
    const { map, fire, rayLayer } = mountPair()
    expect(rayLayer().filter).toEqual(rayFilter([]))

    map.querySourceFeatures.mockReturnValue([clusterFeature])
    fire('sourcedata', SITES_EVENT)

    expect(map.setFilter).not.toHaveBeenCalled()
  })

  it('filters the rays to the unclustered site ids once the sites source reports them', () => {
    const { map, fire } = mountPair()
    map.querySourceFeatures.mockReturnValue([unclusteredPoint(2), unclusteredPoint(1)])

    fire('sourcedata', SITES_EVENT)

    expect(map.querySourceFeatures).toHaveBeenCalledWith(SITES_SOURCE_ID)
    expect(map.setFilter).toHaveBeenCalledExactlyOnceWith(WIND_RAY_LAYER_ID, rayFilter([1, 2]))
  })

  it('lists a point repeated across two tiles once', () => {
    const { map, fire } = mountPair()
    map.querySourceFeatures.mockReturnValue([unclusteredPoint(1), unclusteredPoint(1)])

    fire('sourcedata', SITES_EVENT)

    expect(map.setFilter).toHaveBeenCalledWith(WIND_RAY_LAYER_ID, rayFilter([1]))
  })

  it('skips cluster features and non-finite ids when other sites are unclustered', () => {
    const { map, fire } = mountPair()
    map.querySourceFeatures.mockReturnValue([{ properties: { ...clusterFeature.properties, takeoffId: 99 } }, unclusteredPoint(3), { properties: {} }])

    fire('sourcedata', SITES_EVENT)

    expect(map.setFilter).toHaveBeenCalledWith(WIND_RAY_LAYER_ID, rayFilter([3]))
  })

  it('ignores a sourcedata event for the rays source', () => {
    const { map, fire } = mountPair()
    map.querySourceFeatures.mockReturnValue([unclusteredPoint(1), unclusteredPoint(2)])

    fire('sourcedata', { sourceId: RAYS_SOURCE_ID })

    expect(map.setFilter).not.toHaveBeenCalled()
  })

  it('does nothing while the sites source has not finished loading', () => {
    const { map, fire } = mountPair()
    map.isSourceLoaded.mockReturnValue(false)
    map.querySourceFeatures.mockReturnValue([unclusteredPoint(1), unclusteredPoint(2)])

    fire('sourcedata', SITES_EVENT)

    expect(map.setFilter).not.toHaveBeenCalled()
  })

  it('syncs on moveend, and applies an unchanged id list only once', () => {
    const { map, fire } = mountPair()
    map.querySourceFeatures.mockReturnValue([unclusteredPoint(1), unclusteredPoint(2)])

    fire('moveend')
    fire('moveend')

    expect(map.setFilter).toHaveBeenCalledTimes(1)
  })

  it('lets the detail page keep its ray at RAY_MIN_ZOOM, filtered to its one site', () => {
    const { map, fire, rayLayer } = mountPair([{ takeoffId: 179, name: 'Bergen', lat: 60.4, lon: 5.3, wind: 128 }])
    map.querySourceFeatures.mockReturnValue([unclusteredPoint(179)])

    fire('sourcedata', SITES_EVENT)

    expect(rayLayer().minzoom).toBe(RAY_MIN_ZOOM)
    expect(map.setFilter).toHaveBeenCalledWith(WIND_RAY_LAYER_ID, rayFilter([179]))
  })
})

describe('TakeoffsMap hover cursor', () => {
  const TAKEOFFS = [{ takeoffId: 1, name: 'A', lat: 60, lon: 10, wind: 128 }]

  afterEach(() => {
    vi.mocked(MapLibreMap).mockReset()
  })

  function mountHover() {
    const map = fakeLoadedMap()
    render(<TakeoffsMap takeoffs={TAKEOFFS} countryId={160} />)
    return map
  }

  it.each([CLUSTER_LAYER_ID, UNCLUSTERED_NONE_LAYER_ID, UNCLUSTERED_ALL_LAYER_ID, UNCLUSTERED_SOME_LAYER_ID])(
    'wires %s: pointer on enter, cleared on leave',
    (layerId) => {
      const map = mountHover()

      map.fireLayer('mouseenter', layerId)
      expect(map.canvas.style.cursor).toBe('pointer')

      map.fireLayer('mouseleave', layerId)
      expect(map.canvas.style.cursor).toBe('')
    },
  )

  it.each([
    ['keeps the pointer when leaving one of two overlapping site markers', UNCLUSTERED_SOME_LAYER_ID, UNCLUSTERED_NONE_LAYER_ID],
    ['keeps the pointer when leaving a cluster that touches a site marker', CLUSTER_LAYER_ID, UNCLUSTERED_ALL_LAYER_ID],
  ])('%s', (_name, left, stillHovered) => {
    const map = mountHover()

    map.fireLayer('mouseenter', left)
    map.fireLayer('mouseenter', stillHovered)
    map.fireLayer('mouseleave', left)

    expect(map.canvas.style.cursor).toBe('pointer')
  })

  it('clears the cursor once no interactive layer is hovered, even after a repeated mouseenter', () => {
    const map = mountHover()

    map.fireLayer('mouseenter', UNCLUSTERED_SOME_LAYER_ID)
    map.fireLayer('mouseenter', UNCLUSTERED_NONE_LAYER_ID)
    map.fireLayer('mouseleave', UNCLUSTERED_SOME_LAYER_ID)
    map.fireLayer('mouseleave', UNCLUSTERED_NONE_LAYER_ID)
    expect(map.canvas.style.cursor).toBe('')

    map.fireLayer('mouseenter', CLUSTER_LAYER_ID)
    map.fireLayer('mouseenter', CLUSTER_LAYER_ID)
    map.fireLayer('mouseleave', CLUSTER_LAYER_ID)
    expect(map.canvas.style.cursor).toBe('')
  })
})
