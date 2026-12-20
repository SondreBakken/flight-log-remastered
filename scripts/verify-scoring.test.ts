import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SCORING_LAYER_ID, SCORING_LINE_COLOR } from '../src/features/show-flight-track/colors'

// Runs scripts/verify-scoring.mts end to end against a stand-in browser and reads the colour
// line of scene 1 (trip 1001428). The stand-in's screenshots are synthetic frames: a varied
// non-amber background, two amber 20x20 turnpoint badges (DOM markers composited into the
// screenshot, as in the real page) and, only while the scoring line is drawn and its layer is
// not hidden, an amber 3 px row. jsdom cannot decode a PNG, so image decoding and the 2d
// canvas are stubbed to serve those frames to the script's own page function.

type Scenario = 'line-drawn' | 'empty-source' | 'layer-absent'
type LayoutCall = [string, string, string]

function hexToRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16)
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff]
}

const CANVAS = { width: 300, height: 200 }
const AMBER = hexToRgb(SCORING_LINE_COLOR)
const FLAT_BACKGROUND: [number, number, number] = [40, 140, 140]
const BADGES = [
  { x: 50, y: 20 },
  { x: 200, y: 20 },
]
const LINE_ROW = { y0: 100, y1: 102 }
const COLOUR_LINE_MARKER = "scoring overlay's own colour"

const stand = vi.hoisted(() => ({
  scenario: 'line-drawn' as Scenario,
  layoutCalls: [] as LayoutCall[],
  visibility: 'visible',
  frames: new Map<string, (x: number, y: number) => [number, number, number]>(),
}))

const rebuild = (fn: (arg: unknown) => unknown) => new Function(`return (${fn.toString()})`)() as (arg: unknown) => unknown
const window_ = window as unknown as Record<string, unknown>

function currentFramePixel(): (x: number, y: number) => [number, number, number] {
  const scenario = stand.scenario
  const layerHidden = stand.visibility === 'none'
  const lineVisible = scenario === 'line-drawn' && !layerHidden
  const inBadge = (x: number, y: number) => BADGES.some((badge) => x >= badge.x && x < badge.x + 20 && y >= badge.y && y < badge.y + 20)
  return (x, y) => {
    if (inBadge(x, y) || (lineVisible && y >= LINE_ROW.y0 && y <= LINE_ROW.y1)) return AMBER
    // A hidden layer captures a flat frame, so the distinct-colours check only passes on the shown capture.
    if (layerHidden) return FLAT_BACKGROUND
    return [(x * 7) % 100, 100 + ((y * 5) % 156), 100 + (((x + y) * 3) % 156)]
  }
}

vi.mock('playwright', () => {
  function makePage() {
    let tripId = 0
    let frameCount = 0
    const mountScene = () => {
      document.body.innerHTML = `<select>${[
        'Open distance',
        'Out-and-return distance',
        'Distance over 3 points',
        'Distance over 5 points',
        'Flat triangle',
        'FAI triangle',
        'Distance over 4 points',
      ]
        .map((label, index) => `<option data-testid="scoring-overlay-option" value="${index}"${index === 0 ? ' selected' : ''}>${label}</option>`)
        .join('')}</select><p data-testid="scoring-overlay-summary">Open distance: 48.95 km</p><canvas class="maplibregl-canvas"></canvas>${BADGES.map(() => '<div data-testid="turnpoint-marker"></div>').join('')}`
      document.querySelector('.maplibregl-canvas')!.getBoundingClientRect = () => ({ x: 0, y: 0, ...CANVAS }) as DOMRect
      document.querySelectorAll('[data-testid="turnpoint-marker"]').forEach((marker, index) => {
        const rect = { x: BADGES[index]!.x, y: BADGES[index]!.y, width: 20, height: 20 }
        marker.getBoundingClientRect = () => ({ ...rect, left: rect.x, top: rect.y, right: rect.x + 20, bottom: rect.y + 20, toJSON: () => rect }) as DOMRect
      })
      stand.visibility = 'visible'
      window_.__flightTrackMap = {
        style: {},
        getSource: () => ({ serialize: () => ({ data: { features: [] } }) }),
        isSourceLoaded: () => true,
        loaded: () => true,
        getLayer: (id: string) => (id === SCORING_LAYER_ID && stand.scenario !== 'layer-absent' ? {} : undefined),
        setLayoutProperty: (...args: LayoutCall) => {
          stand.layoutCalls.push(args)
          stand.visibility = args[2]
        },
        getCenter: () => ({ toArray: () => [10, 60] }),
        getZoom: () => 9,
        setZoom: () => undefined,
        once: () => undefined,
      }
    }
    return {
      on: () => undefined,
      close: async () => undefined,
      goto: async (target: string) => {
        tripId = Number(/flights\/(\d+)/.exec(target)?.[1])
        mountScene()
      },
      waitForFunction: async (fn: (arg: unknown) => unknown, arg: unknown) => {
        if (!rebuild(fn)(arg)) throw new Error('stand-in timeout')
      },
      waitForTimeout: async () => undefined,
      evaluate: async (fn: (arg: unknown) => unknown, arg: unknown) => rebuild(fn)(arg),
      screenshot: async () => {
        const buffer = Buffer.from(`frame-${tripId}-${(frameCount += 1)}`)
        stand.frames.set(buffer.toString('base64'), currentFramePixel())
        return buffer
      },
    }
  }
  const browser = { newPage: async () => makePage(), close: async () => undefined }
  return { chromium: { launch: async () => browser } }
})

class ExitCalled extends Error {
  constructor(readonly code: number | undefined) {
    super(`process.exit(${code})`)
  }
}

let logLines: string[]
const originalArgv = process.argv

function stubImageDecoding() {
  class FakeImage {
    src = ''
    naturalWidth = CANVAS.width
    naturalHeight = CANVAS.height
    decode = async () => undefined
  }
  vi.stubGlobal('Image', FakeImage)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => {
    let pixel: ((x: number, y: number) => [number, number, number]) | undefined
    return {
      drawImage: (img: { src: string }) => {
        pixel = stand.frames.get(img.src.replace('data:image/png;base64,', ''))
      },
      getImageData: (x0: number, y0: number, width: number, height: number) => {
        const data = new Uint8ClampedArray(width * height * 4)
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            data.set([...pixel!(x0 + x, y0 + y), 255], (y * width + x) * 4)
          }
        }
        return { data }
      },
    }
  }) as unknown as typeof HTMLCanvasElement.prototype.getContext)
}

async function runScript(scenario: Scenario) {
  stand.scenario = scenario
  vi.resetModules()
  // A variable specifier: tsconfig.json does not allow a literal `.mts` import specifier.
  const scriptPath = resolve(import.meta.dirname, 'verify-scoring.mts')
  try {
    await import(/* @vite-ignore */ scriptPath)
  } catch (error) {
    if (!(error instanceof ExitCalled)) throw error
  }
}

const colourLine = () => logLines.find((line) => line.includes(COLOUR_LINE_MARKER))!

beforeEach(() => {
  logLines = []
  stand.layoutCalls = []
  stand.frames.clear()
  process.argv = ['node', 'script']
  delete window_.__flightTrackMap
  stubImageDecoding()
  vi.spyOn(console, 'log').mockImplementation((...args) => void logLines.push(args.join(' ')))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    throw new ExitCalled(code as number | undefined)
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  process.argv = originalArgv
  document.body.innerHTML = ''
  delete window_.__flightTrackMap
})

describe('verify-scoring.mts colour check on trip 1001428', () => {
  it('fails the colour check when the layer draws nothing', async () => {
    await runScript('empty-source')

    expect(colourLine()).toMatch(/^FAIL - /)
  })

  it('fails the colour check, naming the absent layer, without touching its layout', async () => {
    await runScript('layer-absent')

    expect(colourLine()).toMatch(/^FAIL - .*layer absent/)
    expect(stand.layoutCalls).toEqual([])
  })

  it('passes the colour check when the line is drawn, hiding the layer once and restoring it', async () => {
    await runScript('line-drawn')

    expect(colourLine()).toMatch(/^ok - /)
    expect(stand.layoutCalls).toEqual([
      [SCORING_LAYER_ID, 'visibility', 'none'],
      [SCORING_LAYER_ID, 'visibility', 'visible'],
    ])
  })

  it('prints the shown and hidden match counts and keeps the distinct-colours check on the shown capture', async () => {
    await runScript('line-drawn')

    const badgeSamples = BADGES.length * 7 * 7
    const lineSamples = 100
    expect(colourLine()).toContain(`${badgeSamples + lineSamples} shown`)
    expect(colourLine()).toContain(`${badgeSamples} hidden`)
    expect(logLines.find((line) => line.includes('the canvas is not near-uniform'))).toMatch(/^ok - /)
  })
})
