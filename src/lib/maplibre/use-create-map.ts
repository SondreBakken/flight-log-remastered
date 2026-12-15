import { useCallback, useState } from 'react'
import { MapLibreMap, type MapOptions } from 'maplibre-gl'

// Browsers without WebGL make the MapLibre constructor throw synchronously, with no `error`
// event. Every construction error is treated the same: the caller shows a placeholder instead
// of letting the throw replace the whole page.
export function useCreateMap(logLabel: string) {
  const [isMapUnavailable, setIsMapUnavailable] = useState(false)

  const createMap = useCallback(
    (options: MapOptions): MapLibreMap | null => {
      try {
        return new MapLibreMap(options)
      } catch (error) {
        console.error(`[${logLabel}]`, error)
        setIsMapUnavailable(true)
        return null
      }
    },
    [logLabel],
  )

  return { createMap, isMapUnavailable }
}
