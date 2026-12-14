import { vi, type Mock } from 'vitest'
import { MapLibreMap } from 'maplibre-gl'

// Stand-ins for `new MapLibreMap(...)` in a jsdom test that mocks `maplibre-gl` with
// `MapLibreMap: vi.fn()`. The mock implementation is a real `function`, not an arrow: only a
// `function` supports `new`.
export function makeMapConstructionThrow(message: string): Error {
  const thrown = new Error(message)
  vi.mocked(MapLibreMap).mockImplementation(function MapConstructionFailure() {
    throw thrown
  } as unknown as typeof MapLibreMap)
  return thrown
}

// Only the calls the three maps make before any style loads: `isStyleLoaded` answers false, so
// each effect subscribes with `once` and never touches the source or layer APIs.
export function makeMapConstructionSucceed(): void {
  vi.mocked(MapLibreMap).mockImplementation(function MapConstructionSuccess(this: object) {
    Object.assign(this, {
      addControl: vi.fn(),
      on: vi.fn(),
      once: vi.fn(),
      off: vi.fn(),
      remove: vi.fn(),
      isStyleLoaded: vi.fn(() => false),
    })
  } as unknown as typeof MapLibreMap)
}

// The maps built so far, read back from the `MapLibreMap: vi.fn()` mock that
// `makeMapConstructionSucceed` fills in.
export function constructedMaps(): Array<{ remove: Mock; off: Mock }> {
  return vi.mocked(MapLibreMap).mock.instances as unknown as Array<{ remove: Mock; off: Mock }>
}
