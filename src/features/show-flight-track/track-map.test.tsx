import { Activity } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MapLibreMap } from 'maplibre-gl'
import type { ScoringGeometryKind, Track, TrackPoint } from '@/lib/flightlog/types'
import { makeMapConstructionSucceed, makeMapConstructionThrow } from '@/lib/testing/map-construction'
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

  type FakeMap = { remove: ReturnType<typeof vi.fn>; off: ReturnType<typeof vi.fn> }

  function constructedMaps() {
    return vi.mocked(MapLibreMap).mock.instances as unknown as FakeMap[]
  }

  function copyOf<T>(value: T): T {
    return structuredClone(value)
  }

  it('keeps the map and its overlay when points and scoring arrive as equal copies', () => {
    makeMapConstructionSucceed()
    const { rerender } = render(<TrackHoverView points={POINTS} scoring={OPEN_DISTANCE} />)

    rerender(<TrackHoverView points={copyOf(POINTS)} scoring={copyOf(OPEN_DISTANCE)} />)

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
    rerender(<TrackHoverView points={copyOf(POINTS)} scoring={copyOf(OPEN_DISTANCE)} />)

    unmount()

    expect(constructedMaps()[0]!.remove).toHaveBeenCalledTimes(1)
  })

  it('removes the map when hidden in an Activity and builds a second one when shown again', () => {
    makeMapConstructionSucceed()
    const inActivity = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <TrackHoverView points={copyOf(POINTS)} scoring={copyOf(OPEN_DISTANCE)} />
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
