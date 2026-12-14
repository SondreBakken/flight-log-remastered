import { vi, type Mock } from 'vitest'

// Stand-ins for `new MapLibreMap(...)` in a jsdom test that mocks `maplibre-gl`. The mock
// implementation is a real `function`, not an arrow: only a `function` supports `new`.
export function makeMapConstructionThrow(mapConstructor: Mock, message: string): void {
  mapConstructor.mockImplementation(function MapConstructionFailure() {
    throw new Error(message)
  })
}

// Only the calls the three maps make before any style loads: `isStyleLoaded` answers false, so
// each effect subscribes with `once` and never touches the source or layer APIs.
export function makeMapConstructionSucceed(mapConstructor: Mock): void {
  mapConstructor.mockImplementation(function MapConstructionSuccess(this: object) {
    Object.assign(this, {
      addControl: vi.fn(),
      on: vi.fn(),
      once: vi.fn(),
      off: vi.fn(),
      remove: vi.fn(),
      isStyleLoaded: vi.fn(() => false),
    })
  })
}
