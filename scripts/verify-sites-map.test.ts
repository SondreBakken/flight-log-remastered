import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Runs scripts/verify-sites-map.mts end to end against a stand-in browser. Like the app, the
// stand-in's Map button is in the page shell, but a click only registers once the page has
// hydrated, and hydration is also what makes the fetched "N takeoffs" count appear: a click
// before that is lost, which is what the script must not do. waitForFunction runs the rebuilt
// predicate, hydrates the page when it is false, asks once more and throws if it is still false.

type HydrationState = 'hydrates' | 'never-hydrates' | 'fetch-fails'
type Scenario = { negative: HydrationState; main: HydrationState }
type PageName = 'negative' | 'main'
type PageCalls = { clicks: number; selectorWaits: string[]; functionWaits: number }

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
    const calls = () => stand.calls[name]!
    const hydrate = () => {
      const state = stand.scenario[name]
      if (state === 'never-hydrates') return
      hydrated = true
      document.body.insertAdjacentHTML('beforeend', state === 'hydrates' ? '<p>5 takeoffs</p>' : `<p>${FETCH_ERROR_TEXT}</p>`)
    }
    return {
      on: () => undefined,
      close: async () => undefined,
      goto: async (target: string) => {
        url = target
        name = target.includes('__verifyMap') ? 'main' : 'negative'
        stand.calls[name] = { clicks: 0, selectorWaits: [], functionWaits: 0 }
        hydrated = false
        delete window_.__takeoffsMap
        document.body.innerHTML = '<h1>Norway takeoffs</h1><button>List</button><button>Map</button><p>Loading takeoffs…</p>'
      },
      getByRole: () => ({
        waitFor: async () => {
          if (![...document.querySelectorAll('button')].some((button) => button.textContent === 'Map')) throw new Error('no Map button')
        },
        click: async () => {
          calls().clicks += 1
          if (!hydrated) return
          document.body.insertAdjacentHTML('beforeend', '<canvas class="maplibregl-canvas"></canvas>')
          if (url.includes('__verifyMap')) window_.__takeoffsMap = { isSourceLoaded: (id: string) => id === 'takeoff-sites' }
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

const failLines = () => logLines.filter((line) => line.startsWith('FAIL - '))
const mapSettlesLines = () => logLines.filter((line) => line.includes('the map settles'))

beforeEach(() => {
  logLines = []
  exitCodes = []
  stand.calls = {}
  process.argv = ['node', 'script']
  delete window_.__takeoffsMap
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
})

describe('verify-sites-map.mts when Map clicks do nothing until hydration', () => {
  it('opens the map on both pages with exactly one click each', async () => {
    await runScript({ negative: 'hydrates', main: 'hydrates' })

    expect(logLines.filter((line) => line.startsWith('ok - window.__takeoffsMap stays undefined on an ordinary navigation'))).toHaveLength(1)
    expect(mapSettlesLines()).toEqual([expect.stringMatching(/^ok - the map settles/)])
    expect(stand.calls.negative!.clicks).toBe(1)
    expect(stand.calls.main!.clicks).toBe(1)
    // The stand-in leaves window.__takeoffsMapData unset, so this is the only expected failure.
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
    expect(stand.calls.negative!.clicks).toBe(0)
    expect(mapSettlesLines()).toEqual([expect.stringMatching(/^ok - the map settles/)])
  })
})
