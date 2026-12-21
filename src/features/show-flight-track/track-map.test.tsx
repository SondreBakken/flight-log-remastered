import { Activity } from 'react'
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MapLibreMap, Marker } from 'maplibre-gl'
import type { ScoringGeometryKind, Track, TrackPoint } from '@/lib/flightlog/types'
import { constructedMaps, makeMapConstructionSucceed, makeMapConstructionThrow } from '@/lib/testing/map-construction'
import { SCORING_KINDS } from './scoring-overlay'
import { TrackHoverView } from './track-hover-view'
import { TrackMap } from './track-map'

// maplibre-gl is CommonJS, so the module's named exports are listed here rather than spread.
vi.mock('maplibre-gl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('maplibre-gl')>()
  return {
    LngLatBounds: actual.LngLatBounds,
    MapLibreMap: vi.fn(),
    NavigationControl: vi.fn(),
    ScaleControl: vi.fn(),
    // A real `function`, not an arrow: only a `function` supports `new`.
    Marker: vi.fn().mockImplementation(function MarkerMock(this: object) {
      Object.assign(this, {
        setLngLat: vi.fn().mockReturnThis(),
        addTo: vi.fn().mockReturnThis(),
        remove: vi.fn(),
        getElement: vi.fn(() => document.createElement('div')),
      })
    }),
  }
})

const MESSAGE = 'The map cannot be displayed.'
const NO_HOVER = () => {}

function point(secondsFromStart: number, altitude: number): TrackPoint {
  return { lat: 46 + secondsFromStart / 1000, lon: 8, altitude, secondsFromStart }
}

const POINTS = [point(0, 800), point(60, 1200), point(120, 1500)]
const NO_SCORING = Object.fromEntries(SCORING_KINDS.map((kind) => [kind, null])) as Record<ScoringGeometryKind, null> as Track['scoring']

afterEach(() => {
  vi.mocked(MapLibreMap).mockReset()
})

function silenceConsoleError() {
  return vi.spyOn(console, 'error').mockImplementation(() => {})
}

describe('TrackHoverView when the map cannot be constructed', () => {
  it('shows the message, keeps the barogram working and constructs the map once', () => {
    const consoleError = silenceConsoleError()
    makeMapConstructionThrow('Failed to initialize WebGL')

    render(<TrackHoverView points={POINTS} scoring={NO_SCORING} />)

    expect(screen.getByText(MESSAGE)).toBeTruthy()
    const slider = screen.getByRole('slider')
    expect(slider.getAttribute('aria-valuetext')).toBe('No point selected')

    fireEvent.keyDown(slider, { key: 'Home' })

    expect(screen.getByRole('slider').getAttribute('aria-valuetext')).not.toBe('No point selected')
    expect(vi.mocked(MapLibreMap)).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith('[TrackMap]', expect.any(Error))
    consoleError.mockRestore()
  })
})

describe('TrackMap', () => {
  function renderTrackMap(points: TrackPoint[]) {
    return render(
      <TrackMap points={points} hoveredIndex={null} onHoverIndex={NO_HOVER} scoringGeometry={null} />,
    )
  }

  it('hides the altitude legend when construction throws', () => {
    const consoleError = silenceConsoleError()
    makeMapConstructionThrow('Failed to initialize WebGL')

    renderTrackMap(POINTS)

    expect(screen.getByText(MESSAGE)).toBeTruthy()
    expect(screen.queryByText('800 m')).toBeNull()
    consoleError.mockRestore()
  })

  it('shows the altitude legend and no message when construction succeeds', () => {
    makeMapConstructionSucceed()

    renderTrackMap(POINTS)

    expect(screen.getByText('800 m')).toBeTruthy()
    expect(screen.queryByText(MESSAGE)).toBeNull()
  })

  it('keeps the no-points message and constructs no map for an empty track', () => {
    renderTrackMap([])

    expect(screen.getByText('No track points')).toBeTruthy()
    expect(vi.mocked(MapLibreMap)).not.toHaveBeenCalled()
  })
})

describe('TrackHoverView when the data is refreshed', () => {
  const OPEN_DISTANCE: Track['scoring'] = {
    ...NO_SCORING,
    distance_open: { shape: 'line', kind: 'distance_open', name: 'Open distance', distanceKm: 12, turnpointIndices: [0, 1, 2] },
  }

  it('keeps the map and its overlay when points and scoring arrive as equal copies', () => {
    makeMapConstructionSucceed()
    const { rerender } = render(<TrackHoverView points={POINTS} scoring={OPEN_DISTANCE} />)

    rerender(<TrackHoverView points={structuredClone(POINTS)} scoring={structuredClone(OPEN_DISTANCE)} />)

    expect(vi.mocked(MapLibreMap)).toHaveBeenCalledTimes(1)
    expect(constructedMaps()[0]!.remove).not.toHaveBeenCalled()
    expect(constructedMaps()[0]!.off).not.toHaveBeenCalled()
  })

  it('rebuilds the map when the points change', () => {
    makeMapConstructionSucceed()
    const { rerender } = render(<TrackHoverView points={POINTS} scoring={OPEN_DISTANCE} />)

    rerender(<TrackHoverView points={[...POINTS, point(180, 1700)]} scoring={OPEN_DISTANCE} />)

    expect(vi.mocked(MapLibreMap)).toHaveBeenCalledTimes(2)
    expect(constructedMaps()[0]!.remove).toHaveBeenCalledTimes(1)
  })

  it('removes the map once on unmount after an equal-content rerender', () => {
    makeMapConstructionSucceed()
    const { rerender, unmount } = render(<TrackHoverView points={POINTS} scoring={OPEN_DISTANCE} />)
    rerender(<TrackHoverView points={structuredClone(POINTS)} scoring={structuredClone(OPEN_DISTANCE)} />)

    unmount()

    expect(constructedMaps()[0]!.remove).toHaveBeenCalledTimes(1)
  })

  it('removes the map when hidden in an Activity and builds a second one when shown again', () => {
    makeMapConstructionSucceed()
    const inActivity = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <TrackHoverView points={structuredClone(POINTS)} scoring={structuredClone(OPEN_DISTANCE)} />
      </Activity>
    )
    const { rerender } = render(inActivity('visible'))
    rerender(inActivity('visible'))

    rerender(inActivity('hidden'))
    expect(constructedMaps()[0]!.remove).toHaveBeenCalledTimes(1)

    rerender(inActivity('visible'))
    expect(vi.mocked(MapLibreMap)).toHaveBeenCalledTimes(2)
  })
})

// A map whose source and layer calls are stateful, so a removal is observable, and whose
// `isStyleLoaded` answers false by default: the state MapLibre reports while tiles are loading.
function makeLoadableMapConstruction({ isStyleLoaded = false } = {}): void {
  vi.mocked(MapLibreMap).mockImplementation(function LoadableMap(this: object) {
    const sources = new Set<string>()
    const layers = new Set<string>()
    Object.assign(this, {
      addControl: vi.fn(),
      on: vi.fn(),
      once: vi.fn(),
      off: vi.fn(),
      remove: vi.fn(),
      isStyleLoaded: vi.fn(() => isStyleLoaded),
      project: vi.fn(() => ({ x: 0, y: 0 })),
      getCanvas: vi.fn(() => ({ style: {} })),
      addSource: vi.fn((id: string) => void sources.add(id)),
      removeSource: vi.fn((id: string) => void sources.delete(id)),
      getSource: vi.fn((id: string) => (sources.has(id) ? {} : undefined)),
      addLayer: vi.fn((layer: { id: string }) => void layers.add(layer.id)),
      removeLayer: vi.fn((id: string) => void layers.delete(id)),
      getLayer: vi.fn((id: string) => (layers.has(id) ? {} : undefined)),
    })
  } as unknown as typeof MapLibreMap)
}

type LoadableMap = { once: Mock; addSource: Mock; removeSource: Mock; removeLayer: Mock }

function loadableMaps(): LoadableMap[] {
  return vi.mocked(MapLibreMap).mock.instances as unknown as LoadableMap[]
}

function fireStyleLoad(map: LoadableMap): void {
  for (const [event, handler] of map.once.mock.calls) {
    if (event === 'style.load') handler()
  }
}

function scoringAddSourceCalls(map: LoadableMap) {
  return map.addSource.mock.calls.filter(([id]) => id === 'scoring-overlay')
}

describe('TrackHoverView scoring overlay and the map style', () => {
  const OPEN_DISTANCE: Track['scoring'] = {
    ...NO_SCORING,
    distance_open: { shape: 'line', kind: 'distance_open', name: 'Open distance', distanceKm: 12, turnpointIndices: [0, 1, 2] },
  }

  it('switches the overlay while sources are still loading', () => {
    makeLoadableMapConstruction()
    const scoring: Track['scoring'] = {
      ...OPEN_DISTANCE,
      distance_out_and_return: {
        shape: 'line',
        kind: 'distance_out_and_return',
        name: 'Out and return',
        distanceKm: 5,
        turnpointIndices: [0, 2],
      },
    }
    render(<TrackHoverView points={POINTS} scoring={scoring} />)
    const map = loadableMaps()[0]!
    fireStyleLoad(map)

    fireEvent.change(screen.getByLabelText('Scoring overlay'), { target: { value: 'distance_out_and_return' } })

    const calls = scoringAddSourceCalls(map)
    expect(calls).toHaveLength(2)
    expect(calls[1]![1].data).toEqual({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: [[8, 46], [8, 46.12]] }, properties: {} }],
    })
    expect(map.removeLayer.mock.calls.filter(([id]) => id === 'scoring-overlay-line')).toHaveLength(1)
    expect(map.removeSource.mock.calls.filter(([id]) => id === 'scoring-overlay')).toHaveLength(1)
  })

  it('draws the overlay at once, without waiting for style.load, when the style is already loaded', () => {
    makeLoadableMapConstruction({ isStyleLoaded: true })

    render(<TrackHoverView points={POINTS} scoring={OPEN_DISTANCE} />)

    const map = loadableMaps()[0]!
    expect(map.once.mock.calls.filter(([event]) => event === 'style.load')).toHaveLength(0)
    expect(map.addSource.mock.calls.filter(([id]) => id === 'flight-track')).toHaveLength(1)
    expect(scoringAddSourceCalls(map)).toHaveLength(1)
  })

  it("waits for the rebuilt map's style before drawing the overlay", () => {
    makeLoadableMapConstruction()
    const { rerender } = render(<TrackHoverView points={POINTS} scoring={OPEN_DISTANCE} />)
    fireStyleLoad(loadableMaps()[0]!)

    rerender(<TrackHoverView points={[...POINTS, point(180, 1700)]} scoring={OPEN_DISTANCE} />)

    const rebuilt = loadableMaps()[1]!
    expect(scoringAddSourceCalls(rebuilt)).toHaveLength(0)
    fireStyleLoad(rebuilt)
    expect(scoringAddSourceCalls(rebuilt)).toHaveLength(1)
  })

  it('sizes a merged turnpoint badge inline from the width model, so the rendered pill matches the grouping', () => {
    makeLoadableMapConstruction()
    vi.mocked(Marker).mockClear()
    render(<TrackHoverView points={POINTS} scoring={OPEN_DISTANCE} />)

    fireStyleLoad(loadableMaps()[0]!)

    const badge = vi
      .mocked(Marker)
      .mock.calls.map(([options]) => options?.element)
      .find((element) => element?.textContent === 'A/B/C')
    expect(badge?.style.width).toBe('47px')
    expect(badge?.style.height).toBe('20px')
  })
})
