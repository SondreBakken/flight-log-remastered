import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Runs scripts/verify-sites-map.mts end to end against a stand-in browser. Like the app, the
// stand-in's Map button is in the page shell, but a click only registers once the page has
// hydrated, and hydration is also what makes the fetched "N takeoffs" count appear: a click
// before that is lost, which is what the script must not do. waitForFunction runs the rebuilt
// predicate, hydrates the page when it is false, asks once more and throws if it is still false.

type HydrationState = 'hydrates' | 'never-hydrates' | 'fetch-fails'
type PageEvent =
  | { kind: 'response'; status: number; url: string }
  | { kind: 'console'; type: string; text: string; locationUrl: string }
type Scenario = { negative: HydrationState; main: HydrationState; events?: PageEvent[]; mapData?: unknown }
type PageName = 'negative' | 'main'

const COUNT_REASON = 'fetched "N takeoffs" count'
const NEVER_RENDERED_CANVAS = "the negative probe's page never rendered a map canvas"
const FETCH_ERROR_TEXT = 'takeoffs for country 160: request failed'

const stand = vi.hoisted(() => ({
  scenario: undefined as unknown as Scenario,
  calls: {} as Record<string, { clicks: number; selectorWaits: string[]; functionWaits: number }>,
}))

const rebuild = (fn: (arg: unknown) => unknown) => new Function(`return (${fn.toString()})`)() as (arg: unknown) => unknown
const window_ = window as unknown as Record<string, unknown>

vi.mock('playwright', () => {
  function makePage() {
    let name: PageName = 'negative'
    let hydrated = false
    let url = ''
    const handlers: Record<string, ((arg: unknown) => void)[]> = {}
    const emit = (event: PageEvent) => {
      if (event.kind === 'response') {
        const response = { status: () => event.status, url: () => event.url }
        handlers.response?.forEach((handler) => handler(response))
      } else {
        const message = { type: () => event.type, text: () => event.text, location: () => ({ url: event.locationUrl }) }
        handlers.console?.forEach((handler) => handler(message))
      }
    }
    const calls = () => stand.calls[name]!
    const hydrate = () => {
      const state = stand.scenario[name]
      if (state === 'never-hydrates') return
      hydrated = true
      document.body.insertAdjacentHTML('beforeend', state === 'hydrates' ? '<p>5 takeoffs</p>' : `<p>${FETCH_ERROR_TEXT}</p>`)
    }
    return {
      on: (event: string, handler: (arg: unknown) => void) => void (handlers[event] ??= []).push(handler),
      close: async () => undefined,
      goto: async (target: string) => {
        url = target
        name = target.includes('__verifyMap') ? 'main' : 'negative'
        stand.calls[name] = { clicks: 0, selectorWaits: [], functionWaits: 0 }
        hydrated = false
        delete window_.__takeoffsMap
        delete window_.__takeoffsMapData
        document.body.innerHTML = '<h1>Norway takeoffs</h1><button>List</button><button>Map</button><p>Loading takeoffs…</p>'
        if (name === 'main') stand.scenario.events?.forEach(emit)
      },
      getByRole: () => ({
        waitFor: async () => {
          if (![...document.querySelectorAll('button')].some((button) => button.textContent === 'Map')) throw new Error('no Map button')
        },
        click: async () => {
          calls().clicks += 1
          if (!hydrated) return
          document.body.insertAdjacentHTML('beforeend', '<canvas class="maplibregl-canvas"></canvas>')
          if (!url.includes('__verifyMap')) return
          if (stand.scenario.mapData) window_.__takeoffsMapData = stand.scenario.mapData
          window_.__takeoffsMap = {
            style: {},
            getSource: (id: string) => (id === 'takeoff-sites' ? {} : undefined),
            isSourceLoaded: (id: string) => id === 'takeoff-sites',
            getBounds: () => ({ getSouth: () => 58 }),
            getZoom: () => 4,
            queryRenderedFeatures: () => [],
            jumpTo: () => undefined,
            project: () => ({ x: 0, y: 0 }),
            loaded: () => true,
          }
        },
      }),
      waitForSelector: async (selector: string) => {
        calls().selectorWaits.push(selector)
        if (!document.querySelector(selector)) throw new Error('stand-in timeout')
      },
      waitForFunction: async (fn: (arg: unknown) => unknown, arg: unknown) => {
        calls().functionWaits += 1
        const predicate = rebuild(fn)
        if (predicate(arg)) return
        hydrate()
        if (!predicate(arg)) throw new Error('stand-in timeout')
      },
      waitForTimeout: async () => undefined,
      evaluate: async (fn: (arg: unknown) => unknown, arg: unknown) => rebuild(fn)(arg),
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
let exitCodes: (number | undefined)[]
const originalArgv = process.argv

async function runScript(scenario: Scenario) {
  stand.scenario = scenario
  vi.resetModules()
  // A variable specifier: tsconfig.json does not allow a literal `.mts` import specifier.
  const scriptPath = resolve(import.meta.dirname, 'verify-sites-map.mts')
  try {
    await import(/* @vite-ignore */ scriptPath)
  } catch (error) {
    if (!(error instanceof ExitCalled)) throw error
  }
}

const APP_URL = 'http://localhost:3000'
const TEXT_401 = 'Failed to load resource: the server responded with a status of 401 (Unauthorized)'
const TEXT_500 = 'Failed to load resource: the server responded with a status of 500 (Internal Server Error)'
const expectedResponse = (origin = APP_URL): PageEvent => ({ kind: 'response', status: 401, url: `${origin}/api/follows/takeoffs` })
const expectedConsole = (origin = APP_URL): PageEvent => ({ kind: 'console', type: 'error', text: TEXT_401, locationUrl: `${origin}/api/follows/takeoffs` })

const failLines = () => logLines.filter((line) => line.startsWith('FAIL - '))
const responseLine = () => logLines.find((line) => line.includes('no unexpected 4xx/5xx responses'))!
const consoleLine = () => logLines.find((line) => line.includes('no console errors'))!
const mapSettlesLines = () => logLines.filter((line) => line.includes('the map settles'))

beforeEach(() => {
  logLines = []
  exitCodes = []
  stand.calls = {}
  process.argv = ['node', 'script']
  delete window_.__takeoffsMap
  delete window_.__takeoffsMapData
  vi.spyOn(console, 'log').mockImplementation((...args) => void logLines.push(args.join(' ')))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    exitCodes.push(code as number | undefined)
    throw new ExitCalled(code as number | undefined)
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  process.argv = originalArgv
  document.body.innerHTML = ''
  delete window_.__takeoffsMap
  delete window_.__takeoffsMapData
})

describe('verify-sites-map.mts when Map clicks do nothing until hydration', () => {
  it('opens the map on both pages with exactly one click each', async () => {
    await runScript({ negative: 'hydrates', main: 'hydrates' })

    expect(logLines.filter((line) => line.startsWith('ok - window.__takeoffsMap stays undefined on an ordinary navigation'))).toHaveLength(1)
    expect(mapSettlesLines()).toEqual([expect.stringMatching(/^ok - the map settles/)])
    expect(stand.calls.negative!.clicks).toBe(1)
    expect(stand.calls.main!.clicks).toBe(1)
    expect(responseLine()).toBe('ok - no unexpected 4xx/5xx responses (saw: none)')
    expect(consoleLine()).toContain('(saw: none)')
    expect(consoleLine()).toMatch(/^ok - /)
    // The stand-in leaves window.__takeoffsMapData unset, so, unless the scenario gives mapData, this is the only expected failure.
    expect(failLines()).toEqual([expect.stringContaining('window.__takeoffsMapData is present after settling')])
  })
})

describe.each(['never-hydrates', 'fetch-fails'] as const)('verify-sites-map.mts when the main page is %s', (state) => {
  it('fails by name on the count and goes no further on that page', async () => {
    await runScript({ negative: 'hydrates', main: state })

    expect(failLines()).toHaveLength(1)
    expect(failLines()[0]).toContain(COUNT_REASON)
    expect(mapSettlesLines()).toEqual([])
    expect(stand.calls.main).toEqual({ clicks: 0, selectorWaits: [], functionWaits: 1 })
    expect(logLines.filter((line) => line.includes('no unexpected 4xx/5xx responses'))).toHaveLength(1)
    expect(logLines.filter((line) => line.includes('no uncaught page errors'))).toHaveLength(1)
    expect(logLines.filter((line) => line.includes('no console errors'))).toHaveLength(1)
    expect(exitCodes).toEqual([1])
  })
})

describe.each(['never-hydrates', 'fetch-fails'] as const)('verify-sites-map.mts when the negative page is %s', (state) => {
  it('keeps the never-rendered label, adds the count reason and still opens the main map', async () => {
    await runScript({ negative: state, main: 'hydrates' })

    const probeFails = failLines().filter((line) => line.includes(NEVER_RENDERED_CANVAS))
    expect(probeFails).toHaveLength(1)
    expect(probeFails[0]).toContain(COUNT_REASON)
    expect(stand.calls.negative).toEqual({ clicks: 0, selectorWaits: [], functionWaits: 1 })
    expect(mapSettlesLines()).toEqual([expect.stringMatching(/^ok - the map settles/)])
  })
})

describe('verify-sites-map.mts and the signed-out follows request', () => {
  it('accepts the expected 401 and its console error, once per navigation, as many times as they come', async () => {
    const pair = [expectedResponse(), expectedConsole()]
    await runScript({ negative: 'hydrates', main: 'hydrates', events: [...pair, ...pair] })

    expect(responseLine()).toBe('ok - no unexpected 4xx/5xx responses (saw: none)')
    expect(consoleLine()).toBe("ok - no console errors, including MapLibre's own 'error' events (saw: none)")
    expect(failLines()).toEqual([expect.stringContaining('window.__takeoffsMapData is present after settling')])
  })

  it('still fails a 401 for another path, naming only that response and its console error', async () => {
    const other = `${APP_URL}/api/account/pilot-id`
    await runScript({
      negative: 'hydrates',
      main: 'hydrates',
      events: [expectedResponse(), expectedConsole(), { kind: 'response', status: 401, url: other }, { kind: 'console', type: 'error', text: TEXT_401, locationUrl: other }],
    })

    expect(responseLine()).toBe(`FAIL - no unexpected 4xx/5xx responses (saw: 401 ${other})`)
    expect(consoleLine()).toContain(`(saw: ${TEXT_401})`)
    expect(consoleLine()).toMatch(/^FAIL - /)
  })

  it('still fails a 500 for the follows path, naming only that response and its console error', async () => {
    await runScript({
      negative: 'hydrates',
      main: 'hydrates',
      events: [
        expectedResponse(),
        expectedConsole(),
        { kind: 'response', status: 500, url: `${APP_URL}/api/follows/takeoffs` },
        { kind: 'console', type: 'error', text: TEXT_500, locationUrl: `${APP_URL}/api/follows/takeoffs` },
      ],
    })

    expect(responseLine()).toBe(`FAIL - no unexpected 4xx/5xx responses (saw: 500 ${APP_URL}/api/follows/takeoffs)`)
    expect(consoleLine()).toContain(`(saw: ${TEXT_500})`)
    expect(consoleLine()).toMatch(/^FAIL - /)
  })

  it('still fails an app console.error that copies the 401 text without the request location', async () => {
    await runScript({
      negative: 'hydrates',
      main: 'hydrates',
      events: [expectedResponse(), expectedConsole(), { kind: 'console', type: 'error', text: TEXT_401, locationUrl: '' }],
    })

    expect(responseLine()).toBe('ok - no unexpected 4xx/5xx responses (saw: none)')
    expect(consoleLine()).toMatch(/^FAIL - /)
    expect(consoleLine().split(TEXT_401)).toHaveLength(2)
  })

  it('accepts the origin of the given url, not a fixed one', async () => {
    const given = 'http://localhost:4136'
    process.argv = ['node', 'script', `${given}/countries/160/takeoffs?__verifyMap`]
    await runScript({
      negative: 'hydrates',
      main: 'hydrates',
      events: [expectedResponse(given), expectedConsole(given), expectedResponse(APP_URL)],
    })

    expect(responseLine()).toBe(`FAIL - no unexpected 4xx/5xx responses (saw: 401 ${APP_URL}/api/follows/takeoffs)`)
    expect(consoleLine()).toMatch(/^ok - /)
  })
})

const siteAt = (takeoffId: number, windCategory: string, coordinates: [number, number]) => ({
  geometry: { type: 'Point', coordinates },
  properties: { takeoffId, windCategory },
})
const mapDataWith = (sites: ReturnType<typeof siteAt>[]) => ({
  excludedCount: 0,
  plottedCount: sites.length,
  sites: { features: sites },
  rays: { features: [] },
})
const lineContaining = (text: string) => logLines.find((line) => line.includes(text))

describe('verify-sites-map.mts when the dataset has few "some" sites', () => {
  it('fails by name, skips the ray section and still reaches finish when no "some" site exists', async () => {
    await runScript({ negative: 'hydrates', main: 'hydrates', mapData: mapDataWith([siteAt(1, 'none', [10, 60])]) })

    expect(lineContaining('at least one site classifies as "some"')).toMatch(/^FAIL - /)
    expect(lineContaining('a "some" site with no other plotted site')).toMatch(/^FAIL - /)
    expect(lineContaining('a ray renders at RAY_MIN_ZOOM')).toBeUndefined()
    expect(responseLine()).toMatch(/^ok - /)
    expect(logLines.filter((line) => line.includes('no uncaught page errors'))).toHaveLength(1)
    expect(consoleLine()).toMatch(/^ok - /)
    expect(exitCodes).toEqual([1])
  })

  it('still samples rays when "some" sites exist but none is isolated', async () => {
    await runScript({
      negative: 'hydrates',
      main: 'hydrates',
      mapData: mapDataWith([siteAt(1, 'some', [10, 60]), siteAt(2, 'some', [10.05, 60.05])]),
    })

    expect(lineContaining('a "some" site with no other plotted site')).toMatch(/^FAIL - /)
    expect(lineContaining('a ray renders at RAY_MIN_ZOOM')).toMatch(/^FAIL - /)
    expect(lineContaining('zoomed past the wind-ray minzoom')).toMatch(/^FAIL - /)
    expect(exitCodes).toEqual([1])
  })
})
