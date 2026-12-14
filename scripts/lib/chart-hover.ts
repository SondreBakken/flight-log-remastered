import { DEFAULT_CHART_BOUNDS, xToSecondsFromStart } from '../../src/features/show-flight-track/barogram-math'

// The time the chart itself maps to a fraction of the full SVG width, padding included.
// Delegates to the app's own x-to-seconds mapping so the verify script never keeps a second copy.
export function expectedSecondsAtFraction(maxSeconds: number, svgWidthFraction: number): number {
  return xToSecondsFromStart({ bounds: DEFAULT_CHART_BOUNDS, maxSeconds }, DEFAULT_CHART_BOUNDS.width * svgWidthFraction)
}
