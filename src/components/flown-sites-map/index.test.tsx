import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MapLibreMap } from 'maplibre-gl'
import { makeMapConstructionThrow } from '@/lib/testing/map-construction'
import { FlownSitesMap } from './index'
import type { FlownSiteMarker } from './build-flown-sites-geojson'

// maplibre-gl is CommonJS: spreading the original module yields only `default`, so the named
// exports the component imports are listed here.
vi.mock('maplibre-gl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('maplibre-gl')>()
  return { LngLatBounds: actual.LngLatBounds, MapLibreMap: vi.fn(), NavigationControl: vi.fn(), Popup: vi.fn() }
})

const MESSAGE = 'The map cannot be displayed.'
const BISMO: FlownSiteMarker = { takeoffId: 15, countryId: 160, name: 'Bismo (Riksanlegget)', lat: 61.6, lon: 8.5, flightCount: 3 }

let consoleError: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.mocked(MapLibreMap).mockReset()
  consoleError.mockRestore()
})

function renderBesideLogbook(className?: string) {
  return render(
    <>
      <p>Logbook</p>
      <FlownSitesMap sites={[BISMO]} className={className} />
    </>,
  )
}

describe('FlownSitesMap when the map cannot be constructed', () => {
  it.each(['Failed to initialize WebGL', '{"message":"Failed to initialize WebGL"}'])(
    'keeps the page and shows the message for %s',
    (message) => {
      makeMapConstructionThrow(vi.mocked(MapLibreMap), message)

      renderBesideLogbook()

      expect(screen.getByText('Logbook')).toBeTruthy()
      expect(screen.getByText(MESSAGE)).toBeTruthy()
    },
  )

  it('treats an error unrelated to WebGL the same and logs the original error', () => {
    makeMapConstructionThrow(vi.mocked(MapLibreMap), "Invalid type: 'container' must be a String or HTMLElement.")

    renderBesideLogbook()

    expect(screen.getByText(MESSAGE)).toBeTruthy()
    expect(consoleError).toHaveBeenCalledWith('[FlownSitesMap]', expect.objectContaining({ message: expect.stringContaining('Invalid type') }))
  })

  it('logs the very error object the constructor threw', () => {
    const thrown = new Error('Failed to initialize WebGL')
    vi.mocked(MapLibreMap).mockImplementation(function () {
      throw thrown
    })

    renderBesideLogbook()

    expect(consoleError.mock.calls[0]?.[1]).toBe(thrown)
  })

  it.each([
    ['the default', undefined, 'h-[60vh] w-full'],
    ['a passed className', 'h-64 w-full', 'h-64 w-full'],
  ])('keeps the map size classes on the placeholder: %s', (_label, className, expected) => {
    makeMapConstructionThrow(vi.mocked(MapLibreMap), 'Failed to initialize WebGL')

    renderBesideLogbook(className)

    const placeholder = screen.getByText(MESSAGE)
    expect(placeholder.className).toContain(expected)
    expect(placeholder.parentElement?.className).toContain('border-frame')
  })

  it('constructs once and does not retry on re-render', () => {
    makeMapConstructionThrow(vi.mocked(MapLibreMap), 'Failed to initialize WebGL')

    const { rerender } = renderBesideLogbook()
    rerender(
      <>
        <p>Logbook</p>
        <FlownSitesMap sites={[BISMO]} />
      </>,
    )

    expect(vi.mocked(MapLibreMap)).toHaveBeenCalledTimes(1)
  })
})
